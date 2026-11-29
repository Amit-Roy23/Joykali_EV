import mongoose from "mongoose";
import { JWTPayload } from "@/types";
import { Dealer } from "@/models/Dealer";
import { Distributor } from "@/models/Distributor";
import { User } from "@/models/User";
import { hashPassword } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { passwordProblem } from "@/lib/passwordRules";

/**
 * Portal logins of a dealer / sub dealer / distributor / super distributor.
 * The Admin (or BH) sets the password; the partner is asked to choose their own at the first sign-in.
 */
export class LoginError extends Error {
  status: number;
  constructor(m: string, status = 400) {
    super(m);
    this.status = status;
  }
}

async function partyOf(type: "dealer" | "distributor", id: string) {
  if (!mongoose.isValidObjectId(id)) throw new LoginError("Not found", 404);
  const p: any = type === "dealer" ? await Dealer.findById(id).lean() : await Distributor.findById(id).lean();
  if (!p) throw new LoginError(`${type === "dealer" ? "Dealer" : "Distributor"} not found`, 404);
  return p;
}

export async function listPartnerLogins(type: "dealer" | "distributor", id: string) {
  const p = await partyOf(type, id);
  return User.find({ [type]: p._id }).select("name email phone employeeCode status lastLoginAt mustChangePassword").sort({ createdAt: 1 }).lean();
}

export async function createPartnerLogin(user: JWTPayload, type: "dealer" | "distributor", id: string, b: any) {
  if (!(await hasPermission(user.role, type === "dealer" ? "dealer.manage" : "distributor.manage"))) throw new LoginError("Not allowed", 403);
  const p = await partyOf(type, id);
  if (p.status === "INACTIVE") throw new LoginError("This partner is inactive — make it active first");
  const name = String(b.name || "").trim();
  const email = String(b.email || "").toLowerCase().trim();
  const phone = String(b.phone || p.phone || "").replace(/\D/g, "").slice(-10);
  if (name.length < 2) throw new LoginError("Enter the person's name");
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new LoginError("Enter a valid email — it is used to sign in");
  if (!/^[6-9]\d{9}$/.test(phone)) throw new LoginError("Mobile must be a 10-digit number");
  const pw = passwordProblem(b.password, 8);
  if (pw) throw new LoginError(`Password: ${pw}`);
  if (await User.exists({ email })) throw new LoginError("That email already has a login", 409);
  const code = type === "dealer" ? p.dealerCode : p.distributorCode;
  const count = await User.countDocuments({ [type]: p._id });
  const role = type === "dealer" ? (p.tier === "SUB_DEALER" ? "SUB_DEALER" : "DEALER") : p.tier === "SUPER_DISTRIBUTOR" ? "SUPER_DISTRIBUTOR" : "DISTRIBUTOR";
  let employeeCode = count === 0 ? code : `${code}-${count + 1}`;
  while (await User.exists({ employeeCode })) employeeCode = `${code}-${Math.floor(Math.random() * 900 + 100)}`;
  const u = await User.create({
    employeeCode,
    name,
    email,
    phone,
    role,
    [type]: p._id,
    designation: `${role === "SUB_DEALER" ? "Sub dealer" : role === "DEALER" ? "Dealer" : role === "SUPER_DISTRIBUTOR" ? "Super distributor" : "Distributor"} — ${p.name}`,
    joiningDate: new Date(),
    status: "ACTIVE",
    passwordHash: await hashPassword(String(b.password)),
    mustChangePassword: b.mustChangePassword !== false,
  });
  await logAudit({ user, action: "CREATE", resource: type === "dealer" ? "DEALER" : "DISTRIBUTOR", resourceId: id, after: { login: u.employeeCode, email } });
  return { _id: u._id, employeeCode: u.employeeCode, email: u.email };
}

/** Reset / switch off one partner login (it must belong to this partner). */
export async function updatePartnerLogin(user: JWTPayload, type: "dealer" | "distributor", id: string, loginId: string, b: any) {
  if (!(await hasPermission(user.role, type === "dealer" ? "dealer.manage" : "distributor.manage"))) throw new LoginError("Not allowed", 403);
  const p = await partyOf(type, id);
  if (!mongoose.isValidObjectId(loginId)) throw new LoginError("Login not found", 404);
  const u: any = await User.findOne({ _id: loginId, [type]: p._id });
  if (!u) throw new LoginError("Login not found", 404);
  if (b.password !== undefined) {
    const pw = passwordProblem(b.password, 8);
    if (pw) throw new LoginError(`Password: ${pw}`);
    u.passwordHash = await hashPassword(String(b.password));
    u.mustChangePassword = true;
    u.failedLoginAttempts = 0;
    u.lockUntil = null;
  }
  if (b.status && ["ACTIVE", "INACTIVE"].includes(b.status)) {
    if (b.status === "ACTIVE" && p.status === "INACTIVE") throw new LoginError("The partner is inactive — make it active first");
    u.status = b.status;
  }
  await u.save();
  await logAudit({ user, action: "UPDATE", resource: type === "dealer" ? "DEALER" : "DISTRIBUTOR", resourceId: id, after: { login: u.employeeCode, reset: b.password !== undefined, status: u.status } });
  return { ok: true, status: u.status };
}
