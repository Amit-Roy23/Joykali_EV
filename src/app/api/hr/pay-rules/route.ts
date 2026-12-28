import { handle } from "@/lib/route";
import { payRules, savePayRules } from "@/services/hrService";

/** HR setup: company pay rule for days off (no work no pay / fixed days off), late cut, tracking start. */
export const GET = handle(async () => payRules(), "hr.manage");
export const PUT = handle(async ({ req, user }) => savePayRules(user, await req.json()), "hr.manage");
