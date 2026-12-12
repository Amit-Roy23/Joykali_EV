import { handle } from "@/lib/route";
import { cancelSupplierEntry } from "@/services/supplierService";

/** Cancel a supplier payment or credit note entered by mistake: { reason } */
export const DELETE = handle(async ({ req, user, params }) => cancelSupplierEntry(user, params.id, (await req.json().catch(() => ({})))?.reason), "accounts.manage", "Failed to cancel");
