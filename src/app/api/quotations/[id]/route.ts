import { handle } from "@/lib/route";
import { copyQuotation, getQuotation, moveQuotation, setQuotationStatus, updateQuotation } from "@/services/quotationService";

export const GET = handle(async ({ user, params }) => getQuotation(user, params.id));

/** Edit a draft. */
export const PUT = handle(async ({ req, user, params }) => updateQuotation(user, params.id, await req.json()), undefined, "Could not save the quotation");

/** { action: SEND | ACCEPT | REJECT | CANCEL | CONVERT | REOPEN, note?, ref? } or { action: REVISE | COPY } (returns the new quote). */
export const PATCH = handle(async ({ req, user, params }) => {
  const body = await req.json();
  if (body.action === "REVISE" || body.action === "COPY") return copyQuotation(user, params.id, body.action);
  // { action: MOVE, kind: DEALER | DISTRIBUTOR, refId, reprice? } — put the quote on a dealer / distributor record
  if (body.action === "MOVE") return moveQuotation(user, params.id, body);
  return setQuotationStatus(user, params.id, body);
}, undefined, "Could not update the quotation");
