import mongoose from "mongoose";
import { JWTPayload, UserRole } from "@/types";
import { SalaryStructure } from "@/models/SalaryStructure";
import { PayrollRun } from "@/models/PayrollRun";
import { Setting } from "@/models/Setting";
import { User } from "@/models/User";
import { canManageRole } from "@/lib/rbac";
import { periodFor, periodOf } from "@/lib/period";
import { logAudit } from "@/lib/audit";
import { breakupFromGross, computePayslip, grossForCtc, legacyFields } from "./salaryTemplateEngine";
import { currentPeriod, setupFor, SalarySetup } from "./salaryTemplateService";
import { monthLines } from "./payrollCalc";

export class SalaryError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface SalaryInput {
  mode: "GROSS" | "CTC"; // monthly gross, or annual CTC
  amountRupees: number;
  flags: { pf: boolean; esi: boolean; professionalTax: boolean };
}

/** Automatic split into the company's salary columns + PF/ESI/PT + CTC, for a gross or CTC figure. */
export async function previewSalary(input: SalaryInput & { effectiveMonth?: string }) {
  const amount = Math.round(Number(input.amountRupees) * 100);
  if (!Number.isFinite(amount) || amount <= 0) throw new SalaryError("Enter a salary amount");
  const period = /^\d{4}-\d{2}$/.test(input.effectiveMonth || "") ? input.effectiveMonth! : currentPeriod();
  const setup = await setupFor(period);
  const flags = { pf: !!input.flags?.pf, esi: !!input.flags?.esi, professionalTax: !!input.flags?.professionalTax };
  const gross = input.mode === "CTC" ? grossForCtc(amount, setup.components, setup.statutory, flags) : amount;
  return { flags, period, columns: setup.components, source: setup.source, breakup: breakupFromGross(gross, setup.components, setup.statutory, flags) };
}

/** Breakup of a stored structure under the setup of its month (fixed amounts before the first template). */
export function structureBreakup(struct: any, setup: SalarySetup) {
  const lines = monthLines(struct, setup);
  const flags = struct.fixedDeductions || { pf: true, esi: false, professionalTax: true };
  const r = computePayslip({ earnings: lines, deductions: setup.components.filter((c) => c.kind === "DEDUCTION"), statutory: setup.statutory, flags, workingDays: 30, lopDays: 0 });
  const employeeTotal = r.deductions.pf + r.deductions.esi + r.deductions.professionalTax + r.deductionLines.reduce((t, l) => t + l.amount, 0);
  const monthlyCtc = r.grossPay + r.employer.total;
  return {
    gross: r.grossPay,
    ...legacyFields(lines),
    lines: r.earningLines,
    deductionLines: r.deductionLines,
    employee: { pf: r.deductions.pf, esi: r.deductions.esi, professionalTax: r.deductions.professionalTax, total: employeeTotal },
    employer: r.employer,
    netTakeHome: r.grossPay - employeeTotal,
    monthlyCtc,
    annualCtc: monthlyCtc * 12,
  };
}

type RevisionInput = SalaryInput & {
  effectiveMonth: string; // "YYYY-MM"
  reason: string;
  bankDetails?: { accountNo: string; ifsc: string; bankName: string };
  pan?: string;
};

/** Checks shared by a new proposal and an edit of a pending one; returns what is stored. */
async function revisionFields(emp: any, input: RevisionInput, user: JWTPayload, editingId?: string) {
  if (String(emp._id) === String(user.userId)) throw new SalaryError("You cannot propose your own salary", 403);
  if (!canManageRole(user.role, emp.role as UserRole)) {
    throw new SalaryError("You can only propose salaries for roles below yours", 403);
  }
  if (!input.reason?.trim()) throw new SalaryError("Give a reason for the revision");
  const m = /^(\d{4})-(\d{2})$/.exec(input.effectiveMonth || "");
  if (!m) throw new SalaryError("Choose the month the revision takes effect");
  const eff = periodFor(Number(m[1]), Number(m[2]));
  const locked = await PayrollRun.findOne({ year: eff.year, month: eff.month, status: "LOCKED" }).lean();
  if (locked) throw new SalaryError(`Payroll for ${eff.period} is already locked — choose a later month`);
  const now = periodOf(new Date());
  if (eff.start.getTime() > periodFor(now.year + 1, now.month).start.getTime()) {
    throw new SalaryError("Revisions can be scheduled up to 12 months ahead");
  }

  // Bank / PAN: what was typed, else the latest structure on file (any status, so a rejected or
  // first proposal still carries what was entered).
  const notThis = editingId ? { _id: { $ne: editingId } } : {};
  const last: any =
    (await SalaryStructure.findOne({ employee: emp._id, status: { $in: ["APPROVED", "SUPERSEDED", null] }, ...notThis }).sort({ effectiveFrom: -1, createdAt: -1 }).lean()) ||
    (await SalaryStructure.findOne({ employee: emp._id, ...notThis }).sort({ createdAt: -1 }).lean());
  const typed = input.bankDetails || ({} as any);
  const bank = {
    accountNo: String(typed.accountNo || last?.bankDetails?.accountNo || "").replace(/\s/g, ""),
    ifsc: String(typed.ifsc || last?.bankDetails?.ifsc || "").toUpperCase().trim(),
    bankName: String(typed.bankName || last?.bankDetails?.bankName || "").trim(),
  };
  const pan = String(input.pan || last?.pan || "").toUpperCase().trim();
  if (!bank.accountNo || !bank.ifsc || !bank.bankName) throw new SalaryError("Enter the salary bank account number, IFSC and bank name");
  if (!/^\d{6,18}$/.test(bank.accountNo)) throw new SalaryError("Bank account number should be 6–18 digits");
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bank.ifsc)) throw new SalaryError("Invalid IFSC code (e.g. SBIN0001234)");
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) throw new SalaryError("Invalid PAN (e.g. ABCDE1234F)");

  const { breakup, flags } = await previewSalary({ ...input, effectiveMonth: input.effectiveMonth });
  if (breakup.gross < 100000) throw new SalaryError("Gross salary looks too low (below ₹1,000/month)");
  return {
    eff,
    breakup,
    fields: {
      basic: breakup.basic,
      hra: breakup.hra,
      conveyance: breakup.conveyance,
      otherAllowances: breakup.otherAllowances,
      fixedDeductions: flags,
      bankDetails: bank,
      pan,
      effectiveFrom: eff.start,
      grossMonthly: breakup.gross,
      reason: input.reason.trim(),
    },
  };
}

async function employeeFor(employeeId: string) {
  if (!mongoose.isValidObjectId(employeeId)) throw new SalaryError("Employee not found", 404);
  const emp = await User.findById(employeeId).lean();
  if (!emp || emp.role === "DISTRIBUTOR") throw new SalaryError("Employee not found", 404);
  return emp;
}

/**
 * Propose a salary revision (up or down) effective from the 1st of a month. It sits as
 * PENDING_APPROVAL until the Business Head and then the Managing Partner approve.
 */
export async function proposeRevision(employeeId: string, input: RevisionInput, user: JWTPayload) {
  const emp = await employeeFor(employeeId);
  const pending = await SalaryStructure.findOne({ employee: emp._id, status: "PENDING_APPROVAL" }).lean();
  if (pending) throw new SalaryError("A revision for this employee is already awaiting approval — edit or withdraw it instead", 409);
  const { eff, breakup, fields } = await revisionFields(emp, input, user);
  const doc = await SalaryStructure.create({
    employee: emp._id,
    ...fields,
    isActive: false,
    status: "PENDING_APPROVAL",
    approvals: [],
    proposedBy: new mongoose.Types.ObjectId(user.userId),
  });
  await logAudit({
    user,
    action: "CREATE",
    resource: "SALARY",
    resourceId: String(doc._id),
    after: { employee: emp.employeeCode, gross: breakup.gross, effective: eff.period, reason: input.reason },
  });
  return doc;
}

async function pendingRevision(employeeId: string, structureId: string) {
  if (!mongoose.isValidObjectId(structureId)) throw new SalaryError("Revision not found", 404);
  const doc = await SalaryStructure.findOne({ _id: structureId, employee: employeeId });
  if (!doc) throw new SalaryError("Revision not found", 404);
  if (doc.status !== "PENDING_APPROVAL") throw new SalaryError("Only a revision still awaiting approval can be changed — propose a new one instead", 409);
  return doc;
}

/** Correct a pending revision. Any approvals already given are cleared: the new figures need fresh approval. */
export async function updateRevision(employeeId: string, structureId: string, input: RevisionInput, user: JWTPayload) {
  const emp = await employeeFor(employeeId);
  const doc = await pendingRevision(String(emp._id), structureId);
  const before = { gross: doc.grossMonthly, effective: doc.effectiveFrom, reason: doc.reason, approvals: (doc.approvals || []).length };
  const { eff, breakup, fields } = await revisionFields(emp, input, user, structureId);
  const res = await SalaryStructure.updateOne({ _id: doc._id, status: "PENDING_APPROVAL" }, { $set: { ...fields, approvals: [], proposedBy: new mongoose.Types.ObjectId(user.userId) } });
  if (!res.modifiedCount && !res.matchedCount) throw new SalaryError("The revision was approved or rejected meanwhile — reload", 409);
  await logAudit({
    user,
    action: "UPDATE",
    resource: "SALARY",
    resourceId: String(doc._id),
    before,
    after: { employee: emp.employeeCode, gross: breakup.gross, effective: eff.period, reason: input.reason, approvalsCleared: before.approvals },
  });
  return SalaryStructure.findById(doc._id).lean();
}

/** Withdraw a pending revision (the salary in force stays as it is). */
export async function withdrawRevision(employeeId: string, structureId: string, reason: string, user: JWTPayload) {
  const emp = await employeeFor(employeeId);
  if (!canManageRole(user.role, emp.role as UserRole) || String(emp._id) === String(user.userId)) throw new SalaryError("You cannot change this employee's salary", 403);
  const doc = await pendingRevision(String(emp._id), structureId);
  const res = await SalaryStructure.updateOne({ _id: doc._id, status: "PENDING_APPROVAL" }, { $set: { status: "WITHDRAWN", reason: `${doc.reason || ""} · withdrawn${reason?.trim() ? `: ${reason.trim()}` : ""}` } });
  if (!res.modifiedCount) throw new SalaryError("The revision was approved or rejected meanwhile — reload", 409);
  await logAudit({ user, action: "CANCEL", resource: "SALARY", resourceId: String(doc._id), before: { gross: doc.grossMonthly, status: "PENDING_APPROVAL" }, after: { status: "WITHDRAWN", reason } });
  return { ok: true };
}

/** Salary history: in force, scheduled, pending and past structures. */
export async function salaryHistory(employeeId: string) {
  const list = await SalaryStructure.find({ employee: employeeId })
    .populate("proposedBy", "name employeeCode")
    .sort({ effectiveFrom: -1, createdAt: -1 })
    .lean();
  const out = [];
  for (const s of list as any[]) {
    const eff = new Date(new Date(s.effectiveFrom).getTime() + 330 * 60000).toISOString().slice(0, 7);
    const breakup = structureBreakup(s, await setupFor(eff));
    out.push({ ...s, status: s.status || "APPROVED", gross: breakup.gross, breakup });
  }
  return out;
}
