import { handle } from "@/lib/route";
import { LeaveType } from "@/models/Hr";
import { saveLeaveType } from "@/services/masterDataService";

export const GET = handle(async () => LeaveType.find().sort({ code: 1 }).lean(), "hr.self");
export const POST = handle(async ({ req, user }) => saveLeaveType(user, await req.json()), "hr.manage");
