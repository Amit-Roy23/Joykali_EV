import { handle } from "@/lib/route";
import { getWarranty } from "@/services/warrantyService";
import { hasPermission } from "@/lib/rbac";

/** One warranty card with its claims. */
export const GET = handle(async ({ user, params }) => ({ ...(await getWarranty(user, params.id)), canManage: await hasPermission(user.role, "warranty.manage") }), "warranty.view");
