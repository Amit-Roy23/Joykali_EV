import { handle } from "@/lib/route";
import { updateClaim } from "@/services/warrantyService";

/** Move a claim on: { status: SENT_TO_SUPPLIER|RESOLVED|REJECTED, note, resolution, newSerial, supplierId, supplierClaimRef, chargeRupees } */
export const PATCH = handle(async ({ req, user, params }) => updateClaim(user, params.id, await req.json()), "warranty.manage", "Failed to update the claim");
