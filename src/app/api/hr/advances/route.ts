import mongoose from "mongoose";
import { handle } from "@/lib/route";
import { hasPermission } from "@/lib/rbac";
import { AdvanceLoan, ExpenseClaim } from "@/models/Hr";
import { giveAdvance, requestAdvance } from "@/services/hrMoneyService";
import { teamScope } from "@/services/hrService";

/** Advances/loans and claims I can see: mine, my team's (managers), everyone's (HR / approvers). */
export const GET = handle(async ({ user }) => {
  const all = (await hasPermission(user.role, "hr.manage")) || (await hasPermission(user.role, "approvals.sign")) || (await hasPermission(user.role, "accounts.manage"));
  const scope = all ? null : await teamScope(user);
  const f = scope ? { employee: { $in: scope } } : {};
  const [advances, claims] = await Promise.all([
    AdvanceLoan.find(f).sort({ createdAt: -1 }).limit(200).lean(),
    ExpenseClaim.find(f).sort({ createdAt: -1 }).limit(300).select("-__v").lean(),
  ]);
  return { advances, claims, me: new mongoose.Types.ObjectId(user.userId), canGive: (await hasPermission(user.role, "hr.manage")) || (await hasPermission(user.role, "accounts.manage")) };
}, "hr.self");

/** My own request, or (HR / Accounts) { employeeId, ... } for an employee who could not request it. */
export const POST = handle(async ({ req, user }) => {
  const b = await req.json();
  if (b.employeeId && b.employeeId !== user.userId) return giveAdvance(user, b);
  return requestAdvance(user, b);
}, "hr.self");
