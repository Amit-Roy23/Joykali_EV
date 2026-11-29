import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { DEFAULT_ROLE_PERMISSIONS } from "@/lib/rbac";
import { generateEmployeeCode } from "@/lib/codeGenerator";
import { getCurrentPeriod } from "@/lib/period";
import { passwordProblem } from "@/lib/passwordRules";
import { clearSetupCache, setupKeyConfigured, setupKeyMatches, setupState } from "@/lib/setupState";
import { RolePermission } from "@/models/RolePermission";
import { Setting } from "@/models/Setting";
import { User } from "@/models/User";
import { Department, Shift, Holiday, LeaveType } from "@/models/Hr";
import { PayoutPlan } from "@/models/PayoutPlan";
import { ensureAccounts } from "./accountsService";
import { ensurePosts } from "./postService";

export class SetupError extends Error {
  status: number;
  constructor(m: string, status = 400) {
    super(m);
    this.status = status;
  }
}

export interface SetupInput {
  key: string;
  admin: { name: string; email: string; phone: string; password: string; confirmPassword: string };
}

let running = false;

/** What the setup page may show before the key is entered. */
export async function setupStatus() {
  const configured = setupKeyConfigured();
  let completed = false;
  try {
    completed = (await setupState(true)).completed;
  } catch {
    // database not reachable — the page says so on submit
  }
  return {
    keyConfigured: configured,
    completed,
    needsSetup: configured && !completed,
    // demo buttons on the login page only until the real system is set up
    demo: process.env.NEXT_PUBLIC_DEMO_MODE === "true" && !completed,
  };
}

/** Checks the key, and returns current company details to pre-fill the form. */
export async function verifyKey(key: string) {
  if (!setupKeyConfigured()) throw new SetupError("Setup is not switched on. Add SETUP_KEY (12+ characters) in Vercel → Settings → Environment Variables and redeploy.", 403);
  if (!setupKeyMatches(key)) throw new SetupError("Wrong setup key", 403);
  const st = await setupState(true);
  if (st.completed) throw new SetupError("Setup has already been done. Sign in as the Admin.", 409);
  const s: any = await Setting.findOne().lean();
  const counts = await recordCounts();
  return { companyName: s?.companyName || "Joykali EV Mobility", counts };
}

async function recordCounts() {
  await connectToDatabase();
  const db = mongoose.connection.db!;
  const names = ["users", "sales", "vehicles", "dealers", "distributors", "purchases", "payrollruns", "vouchers"];
  const out: Record<string, number> = {};
  for (const n of names) out[n] = await db.collection(n).estimatedDocumentCount().catch(() => 0);
  return out;
}

function validate(input: SetupInput) {
  const a = input.admin || ({} as any);
  const need = (v: any, label: string) => {
    if (!String(v || "").trim()) throw new SetupError(`Enter the ${label}`);
    return String(v).trim();
  };
  const admin = {
    name: need(a.name, "Admin's name"),
    email: need(a.email, "Admin's email").toLowerCase(),
    phone: need(a.phone, "Admin's mobile").replace(/\D/g, "").slice(-10),
    password: String(a.password || ""),
  };
  if (admin.name.length < 3) throw new SetupError("Enter the Admin's full name");
  if (!/^\S+@\S+\.\S+$/.test(admin.email)) throw new SetupError("Admin email is not valid");
  if (!/^[6-9]\d{9}$/.test(admin.phone)) throw new SetupError("Admin mobile must be a 10-digit Indian number");
  const pw = passwordProblem(admin.password, 10);
  if (pw) throw new SetupError(`Admin password: ${pw}`);
  if (admin.password !== a.confirmPassword) throw new SetupError("The two passwords do not match");
  return { admin };
}

/** Erase every record in every collection (indexes stay). */
async function eraseEverything() {
  const db = mongoose.connection.db!;
  const cols = await db.listCollections({}, { nameOnly: true }).toArray();
  for (const c of cols) {
    if (c.name.startsWith("system.")) continue;
    await db.collection(c.name).deleteMany({});
  }
  return cols.length;
}

/** What a clean system needs to work: role matrix, HR basics, posts, cash & bank accounts, the payout structure. */
async function baseData(companyName: string, byName: string) {
  for (const [role, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    await RolePermission.updateOne({ role }, { $set: { role, permissions } }, { upsert: true });
  }
  // Company details are filled in by the Admin under Settings (the dashboard reminds until they are).
  await Setting.create({
    companyName,
    state: "West Bengal",
    stateCode: "19",
    brandTagline: "Electric Vehicle Dealership & Enterprise Network",
    codePrefixes: { employee: "JKE", dealer: "JKD", sale: "JKS", purchase: "JKP", payroll: "PR", payslip: "PS" },
    statutoryDeductions: { pfRate: 12, esiRate: 0.75, ptMonthlyPaise: 20000, pfEnabled: true, esiEnabled: true, ptEnabled: true, ptMode: "WB_SLAB" },
    hr: { trackingFrom: `${getCurrentPeriod()}-01`, latesPerHalfDay: 3, otMultiplier: 2, otEligibleRoles: ["FEC", "OUTLET"], maxAdvancePctOfGross: 50, maxLoanMultipleOfGross: 3, idleLogoutMinutes: 30 },
  });
  await Department.create([
    { name: "Sales", code: "SAL" },
    { name: "Channel & Logistics", code: "CHL" },
    { name: "Accounts & Admin", code: "ADM" },
    { name: "Human Resources", code: "HR" },
    { name: "Showrooms", code: "SHR" },
  ]);
  await Shift.create({ name: "General", code: "GEN", start: "09:30", end: "18:30", graceMinutes: 10, halfDayMinutes: 240, fullDayMinutes: 480, weeklyOffs: [0], isDefault: true });
  const y = new Date().getFullYear();
  await Holiday.create(
    [
      [`${y}-01-26`, "Republic Day"],
      [`${y}-08-15`, "Independence Day"],
      [`${y}-10-02`, "Gandhi Jayanti"],
      [`${y + 1}-01-26`, "Republic Day"],
    ].map(([date, name]) => ({ date, name, kind: "NATIONAL" }))
  );
  await LeaveType.create([
    { code: "CL", name: "Casual leave", annualQuota: 12, paid: true, halfDayAllowed: true },
    { code: "SL", name: "Sick leave", annualQuota: 7, paid: true, halfDayAllowed: true },
    { code: "EL", name: "Earned leave", annualQuota: 15, carryForwardMax: 30, paid: true, encashable: true, halfDayAllowed: false },
    { code: "LOP", name: "Unpaid leave", annualQuota: 0, paid: false, halfDayAllowed: true },
  ]);
  await ensurePosts();
  await ensureAccounts();
  // Joykali's payout structure (from their sheet) — editable under Incentives → Payout structure.
  const R = (r: number) => r * 100;
  await PayoutPlan.create([
    { role: "ASM", effectiveFrom: getCurrentPeriod(), salary: R(26000), perDealer: R(500), dealerTarget: 40, dealerPay: "ON_TARGET", vehicleTarget: 600, perVehicle: R(60), vehiclePay: "ON_TARGET", ta: R(2000), measure: "TEAM", headcount: 1, updatedByName: byName },
    { role: "FEC", effectiveFrom: getCurrentPeriod(), salary: R(18000), perDealer: R(1000), dealerTarget: 5, dealerPay: "ON_TARGET", vehicleTarget: 75, perVehicle: R(180), vehiclePay: "ON_TARGET", ta: R(3000), measure: "SELF", headcount: 1, updatedByName: byName },
  ]);
}

export async function completeSetup(input: SetupInput) {
  if (!setupKeyConfigured()) throw new SetupError("Setup is not switched on (SETUP_KEY is missing)", 403);
  if (!setupKeyMatches(input?.key)) throw new SetupError("Wrong setup key", 403);
  const { admin } = validate(input);
  if (running) throw new SetupError("Setup is already running — wait a moment", 409);
  running = true;
  try {
    await connectToDatabase();
    if ((await setupState(true)).completed) throw new SetupError("Setup has already been done", 409);
    const prev: any = await Setting.findOne().select("companyName").lean();
    const companyName = String(prev?.companyName || "").trim() || "Joykali EV Mobility";
    const at = new Date();
    // All demo / test data goes; the basics a working system needs are created again.
    await eraseEverything();
    await baseData(companyName, admin.name);
    const adminUser: any = await User.create({
      employeeCode: await generateEmployeeCode("ADMIN"),
      name: admin.name,
      email: admin.email,
      phone: admin.phone,
      role: "ADMIN",
      designation: "System Administrator",
      joiningDate: at,
      status: "ACTIVE",
      passwordHash: await hashPassword(admin.password),
      mustChangePassword: false,
    });
    await ensurePosts(); // links the Admin to the Admin post
    // every session from before this moment ends (rounded up to the next second — tokens carry whole seconds)
    const cutoff = new Date(Math.ceil((Date.now() + 1) / 1000) * 1000);
    await Setting.updateOne({}, { $set: { setupCompletedAt: at, setupByName: admin.name, sessionsValidAfter: cutoff } });
    clearSetupCache();
    return { ok: true, adminCode: adminUser.employeeCode, adminEmail: adminUser.email };
  } finally {
    running = false;
  }
}
