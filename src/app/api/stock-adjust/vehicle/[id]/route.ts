import { handle } from "@/lib/route";
import { hasPermission } from "@/lib/rbac";
import { errorResponse } from "@/lib/apiHelper";
import { removeOpeningVehicle } from "@/services/stockAdjustService";

/** Remove an opening-stock vehicle keyed by mistake (untouched in the warehouse only). */
export const DELETE = handle(async ({ user, params }) => {
  if (!(await hasPermission(user.role, "inventory.manage")) && !(await hasPermission(user.role, "warehouse.transfer"))) return errorResponse("Not allowed", 403);
  return removeOpeningVehicle(user, params.id);
});
