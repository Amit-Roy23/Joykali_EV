import { handle } from "@/lib/route";
import { deleteEmployeeDoc } from "@/services/employeeDocService";

export const DELETE = handle(async ({ user, params }) => deleteEmployeeDoc(user, params.docId), "hr.self");
