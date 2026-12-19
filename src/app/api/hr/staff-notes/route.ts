import mongoose from "mongoose";
import { handle } from "@/lib/route";
import { hasPermission } from "@/lib/rbac";
import { StaffNote } from "@/models/Hr";
import { cancelStaffNote, createStaffNote, STAFF_CREDIT_REASONS, STAFF_DEBIT_REASONS } from "@/services/hrMoneyService";

/** Staff credit / debit notes: everyone's for HR / Accounts / payroll, otherwise only my own. */
export const GET = handle(async ({ user }) => {
  const all = (await hasPermission(user.role, "payroll.adjust")) || (await hasPermission(user.role, "hr.manage")) || (await hasPermission(user.role, "payslip.view.all"));
  const list = await StaffNote.find(all ? {} : { employee: new mongoose.Types.ObjectId(user.userId) })
    .sort({ date: -1, createdAt: -1 })
    .limit(500)
    .lean();
  return {
    notes: list,
    reasons: { credit: STAFF_CREDIT_REASONS, debit: STAFF_DEBIT_REASONS },
    canManage: (await hasPermission(user.role, "payroll.adjust")) || (await hasPermission(user.role, "hr.manage")),
  };
}, "hr.self");

/** { employeeId, kind: CREDIT | DEBIT, amountRupees, reason, narration?, date?, startPeriod? } */
export const POST = handle(async ({ req, user }) => createStaffNote(user, await req.json()), "hr.self", "Failed to save the note");

/** Cancel: { id, reason } */
export const PATCH = handle(async ({ req, user }) => {
  const b = await req.json();
  return cancelStaffNote(user, b.id, b.reason);
}, "hr.self", "Failed to cancel the note");
