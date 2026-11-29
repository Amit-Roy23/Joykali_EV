import { handle } from "@/lib/route";
import { upsertDepartment } from "@/services/hrService";

export const PUT = handle(async ({ req, user, params }) => upsertDepartment(user, { ...(await req.json()), id: params.id }), "hr.manage");
