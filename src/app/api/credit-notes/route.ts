import { handle } from "@/lib/route";
import { errorResponse } from "@/lib/apiHelper";
import { hasPermission } from "@/lib/rbac";
import { cancelPartnerCreditNote, cancelPartnerDebitNote, creditNoteRegister, issuePartnerCreditNote, issuePartnerDebitNote, PARTNER_CN_REASONS, PARTNER_DN_REASONS } from "@/services/creditNoteService";
import { cancelSupplierEntry, recordSupplierCreditNote, recordSupplierDebitNote, recordSupplierDebitNoteIn, SUPPLIER_CN_REASONS, SUPPLIER_DN_IN_REASONS, SUPPLIER_DN_REASONS } from "@/services/supplierService";

const REASONS = { partner: PARTNER_CN_REASONS, supplier: SUPPLIER_CN_REASONS, partnerDebit: PARTNER_DN_REASONS, supplierDebit: SUPPLIER_DN_REASONS, supplierDebitIn: SUPPLIER_DN_IN_REASONS };

/** Credit & debit notes: given to / raised on dealers and distributors, received from / raised on suppliers. ?from=&to= */
export const GET = handle(async ({ req, user }) => {
  const p = req.nextUrl.searchParams;
  // The reasons list is harmless; the register (every partner's notes) is for Accounts only.
  if (p.get("reasons")) return { reasons: REASONS };
  if (!(await hasPermission(user.role, "accounts.view")) && !(await hasPermission(user.role, "ledger.manage"))) return errorResponse("Not allowed", 403);
  return {
    ...(await creditNoteRegister({ from: p.get("from") || undefined, to: p.get("to") || undefined })),
    reasons: REASONS,
    canGive: await hasPermission(user.role, "ledger.manage"),
    canRecordSupplier: await hasPermission(user.role, "accounts.manage"),
  };
});

/**
 * { side: "partner", partyType, partyId, ... } gives a credit note; { side: "supplier", supplierId, supplierRef, ... } records one received.
 * kind: "DEBIT" raises a debit note instead (on the partner, or on the supplier).
 * kind: "DEBIT_IN" (supplier side) records a debit note the supplier sent us: we owe more.
 */
export const POST = handle(async ({ req, user }) => {
  const b = await req.json();
  const debit = b.kind === "DEBIT";
  if (b.side === "supplier") return b.kind === "DEBIT_IN" ? recordSupplierDebitNoteIn(user, b) : debit ? recordSupplierDebitNote(user, b) : recordSupplierCreditNote(user, b);
  return debit ? issuePartnerDebitNote(user, b) : issuePartnerCreditNote(user, b);
}, undefined, "Failed to save the note");

/** Cancel: { side, kind?, id, reason } */
export const PATCH = handle(async ({ req, user }) => {
  const b = await req.json();
  if (b.side === "supplier") return cancelSupplierEntry(user, b.id, b.reason);
  return b.kind === "DEBIT" ? cancelPartnerDebitNote(user, b.id, b.reason) : cancelPartnerCreditNote(user, b.id, b.reason);
}, undefined, "Failed to cancel the note");
