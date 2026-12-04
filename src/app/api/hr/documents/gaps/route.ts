import { handle } from "@/lib/route";
import { documentGaps } from "@/services/employeeDocService";

/** Active employees missing photo / Aadhaar / PAN / appointment letter, or with papers waiting for HR. */
export const GET = handle(async ({ user }) => documentGaps(user), "employee.view");
