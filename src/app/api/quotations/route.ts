import { handle } from "@/lib/route";
import { createQuotation, listQuotations } from "@/services/quotationService";

/** Quotations the user can see (own / team / all, like sales). ?status=OPEN|EXPIRED|DRAFT|SENT|…&q= */
export const GET = handle(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  return listQuotations(user, { status: sp.get("status") || undefined, q: sp.get("q") || undefined, partyRef: sp.get("party") || undefined });
});

export const POST = handle(async ({ req, user }) => createQuotation(user, await req.json()), undefined, "Could not save the quotation");
