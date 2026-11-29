import { handle } from "@/lib/route";
import { deleteRecord } from "@/services/masterDataService";

/**
 * Delete a master record (supplier, territory, outlet, department, shift, warehouse, model, item, dealer,
 * distributor, fleet, employee, money-account, scheme). Refused with the list of uses when anything still
 * points at it — then it should be marked inactive instead.
 */
export const DELETE = handle(async ({ user, params }) => deleteRecord(user, params.kind, params.id));
