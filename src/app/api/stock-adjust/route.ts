import { handle } from "@/lib/route";
import { hasPermission } from "@/lib/rbac";
import { errorResponse } from "@/lib/apiHelper";
import { adjustmentRegister, adjustVehicle, countSheet, itemCount, openingItems, openingVehicles } from "@/services/stockAdjustService";

/** Register of adjustments / opening stock, or ?sheet=<warehouseId> for a count sheet. */
export const GET = handle(async ({ req }) => {
  const p = req.nextUrl.searchParams;
  const sheet = p.get("sheet");
  if (sheet) return countSheet(sheet, p.get("condition") === "DEFECTIVE" ? "DEFECTIVE" : "GOOD");
  return adjustmentRegister({ from: p.get("from") || undefined, to: p.get("to") || undefined, kind: p.get("kind") || undefined });
}, "inventory.view");

/** { action: "count" | "opening-items" | "opening-vehicles" | "vehicle", ... } — warehouse rights are checked per warehouse. */
export const POST = handle(async ({ req, user }) => {
  if (!(await hasPermission(user.role, "inventory.manage")) && !(await hasPermission(user.role, "warehouse.transfer"))) return errorResponse("Not allowed", 403);
  const b = await req.json();
  if (b.action === "count") return itemCount(user, b);
  if (b.action === "opening-items") return openingItems(user, b);
  if (b.action === "opening-vehicles") return openingVehicles(user, b);
  if (b.action === "vehicle") return adjustVehicle(user, { ...b, action: b.change });
  return errorResponse("Unknown action", 400);
});
