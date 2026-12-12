import { User } from "@/models/User";
import { Warehouse } from "@/models/Warehouse";
import { handle } from "@/lib/route";
import { getScopeFilter } from "@/lib/rbac";
import { canSetWarehouseAccess, mainWarehouse, setWarehouseAccess } from "@/services/warehouseService";

/** The warehouses this employee may see stock of (empty = all), and whether the viewer may change it. */
export const GET = handle(async ({ user, params }) => {
  const scope = await getScopeFilter(user, "employees");
  const emp: any = await User.findOne({ $and: [{ _id: params.id }, scope] }).select("role warehouseAccess").lean();
  if (!emp) throw Object.assign(new Error("Employee not found"), { status: 404 });
  await mainWarehouse();
  const warehouses = await Warehouse.find({ status: "ACTIVE" }).select("code name city isMain").sort({ isMain: -1, name: 1 }).lean();
  return { access: (emp.warehouseAccess || []).map(String), warehouses, canEdit: canSetWarehouseAccess(user) };
}, "employee.view");

/** Replace the list: { warehouseIds: [] } (empty = all warehouses). Admin, Managing Partner, Business Head. */
export const PUT = handle(async ({ req, user, params }) => setWarehouseAccess(user, params.id, (await req.json())?.warehouseIds), undefined, "Failed to save warehouse access");
