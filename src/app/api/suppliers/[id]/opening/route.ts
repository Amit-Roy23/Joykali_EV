import { handle } from "@/lib/route";
import { setSupplierOpening } from "@/services/supplierService";

/** What was owed to the supplier before the software: { amountRupees, date, note } (0 removes it). */
export const PUT = handle(async ({ req, user, params }) => setSupplierOpening(user, { ...(await req.json()), supplierId: params.id }), "accounts.manage", "Failed to save the opening balance");
