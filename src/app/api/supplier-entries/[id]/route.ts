import { handle } from "@/lib/route";
import { cancelSupplierEntry, setSupplierEntryUse } from "@/services/supplierService";

/** Cancel a supplier payment, credit note or debit note entered by mistake: { reason } */
export const DELETE = handle(async ({ req, user, params }) => cancelSupplierEntry(user, params.id, (await req.json().catch(() => ({})))?.reason), "accounts.manage", "Failed to cancel");

/** Set it against bills ({ to: "BILLS", purchaseId? }) or keep it on account ({ to: "ON_ACCOUNT" }) */
export const PATCH = handle(async ({ req, user, params }) => setSupplierEntryUse(user, params.id, await req.json()), "accounts.manage", "Failed to update");
