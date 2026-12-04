import { handle } from "@/lib/route";
import { deleteCompanyDoc } from "@/services/companyDocService";

export const DELETE = handle(async ({ user, params }) => deleteCompanyDoc(user, params.id));
