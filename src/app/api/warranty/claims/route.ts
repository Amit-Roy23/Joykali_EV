import { handle } from "@/lib/route";
import { createClaim, listClaims } from "@/services/warrantyService";

/** Claims. ?status=open|OPEN|SENT_TO_SUPPLIER|RESOLVED|REJECTED &q= */
export const GET = handle(async ({ req, user }) => {
  const p = req.nextUrl.searchParams;
  return listClaims(user, { status: p.get("status") || undefined, q: p.get("q") || undefined });
}, "warranty.view");

/** Log a complaint: { warrantyId, part, complaint, reportedOn?, odometerKm? } */
export const POST = handle(async ({ req, user }) => createClaim(user, await req.json()), "warranty.view", "Failed to log the claim");
