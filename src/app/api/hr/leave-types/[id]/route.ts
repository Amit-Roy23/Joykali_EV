import { handle } from "@/lib/route";
import { saveLeaveType } from "@/services/masterDataService";

export const PUT = handle(async ({ req, user, params }) => saveLeaveType(user, await req.json(), params.id), "hr.manage");
