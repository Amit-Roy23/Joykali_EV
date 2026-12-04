import { handle } from "@/lib/route";
import { verifyEmployeeDoc } from "@/services/employeeDocService";

export const POST = handle(async ({ user, params }) => verifyEmployeeDoc(user, params.docId), "hr.manage");
