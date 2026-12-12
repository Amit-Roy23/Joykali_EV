import { handle } from "@/lib/route";
import { errorResponse } from "@/lib/apiHelper";
import { hasPermission } from "@/lib/rbac";
import { cancelPartnerCreditNote, creditNoteRegister, issuePartnerCreditNote, PARTNER_CN_REASONS } from "@/services/creditNoteService";
import { cancelSupplierEntry, recordSupplierCreditNote, SUPPLIER_CN_REASONS } from "@/services/supplierService";

/** Credit notes given to dealers / distributors and received from suppliers. ?from=&to= */
export const GET = handle(async ({ req, user }) => {
  const p = req.nextUrl.searchParams;
  // The reasons list is harmless; the register (every partner's notes) is for Accounts only.
  if (p.get("reasons")) return { reasons: { partner: PARTNER_CN_REASONS, supplier: SUPPLIER_CN_REASONS } };
  if (!(await hasPermission(user.role, "accounts.view")) && !(await hasPermission(user.role, "ledger.manage"))) return errorResponse("Not allowed", 403);
  return {
    ...(await creditNoteRegister({ from: p.get("from") || undefined, to: p.get("to") || undefined })),
    reasons: { partner: PARTNER_CN_REASONS, supplier: SUPPLIER_CN_REASONS },
    canGive: await hasPermission(user.role, "ledger.manage"),
    canRecordSupplier: await hasPermission(user.role, "accounts.manage"),
  };
});

/** { side: "partner", partyType, partyId, ... } gives a credit note; { side: "supplier", supplierId, supplierRef, ... } records one received. */
export const POST = handle(async ({ req, user }) => {
  const b = await req.json();
  if (b.side === "supplier") return recordSupplierCreditNote(user, b);
  return issuePartnerCreditNote(user, b);
}, undefined, "Failed to save the credit note");

/** Cancel: { side, id, reason } */
export const PATCH = handle(async ({ req, user }) => {
  const b = await req.json();
  if (b.side === "supplier") return cancelSupplierEntry(user, b.id, b.reason);
  return cancelPartnerCreditNote(user, b.id, b.reason);
}, undefined, "Failed to cancel the credit note");
