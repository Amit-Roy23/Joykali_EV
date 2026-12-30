import mongoose from "mongoose";
import { JWTPayload } from "@/types";
import { LedgerEntry } from "@/models/LedgerEntry";
import { generateFyCode } from "@/lib/codeGenerator";
import { logAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { istDay, istRange, YMD } from "@/lib/accounting";
import { getParty, supplierRef } from "./creditService";
import { notifyParty, notifyRoles } from "./notificationService";
import { supplierCreditNotes } from "./supplierService";
import { Dealer } from "@/models/Dealer";
import { Distributor } from "@/models/Distributor";

/**
 * Credit notes given to dealers / distributors by hand (defect, rate difference, scheme, goods
 * returned…): a credit on the partner's account, they owe that much less. Debit notes raised on
 * them (price increase, interest on late payment, freight, cheque bounce…): a debit, they owe that
 * much more. GST in either is kept for the GST return. A note entered by mistake is cancelled by a
 * reversing entry, so the account history stays complete.
 */
export class CreditNoteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const PARTNER_CN_REASONS = ["Defective / damaged vehicle or part", "Rate difference", "Scheme / discount", "Goods returned", "Warranty claim", "Short supply", "Other"];

export const PARTNER_DN_REASONS = ["Rate difference / price increase", "Short billed on invoice", "Interest on late payment", "Freight / transport charges", "Cheque bounce / bank charges", "Damage or loss of company material", "Other"];

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const toPaise = (r: any) => Math.round(Number(r) * 100);
const rs = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

async function canIssue(user: JWTPayload, what = "credit notes") {
  if (!(await hasPermission(user.role, "ledger.manage"))) throw new CreditNoteError(`Only Accounts can give ${what}`, 403);
}

/** Amount (with GST) and the GST in it, checked. */
function noteAmounts(input: { amountRupees: any; gstRupees?: any; nonGst?: any }, what: string) {
  const amount = toPaise(input.amountRupees);
  if (input.nonGst === true || input.nonGst === "true") {
    if (!Number.isFinite(amount) || amount <= 0) throw new CreditNoteError(`Enter the ${what} amount`);
    if (input.gstRupees && Number(input.gstRupees) > 0) throw new CreditNoteError(`A non-GST ${what} cannot have GST in it`);
    return { amount, gst: 0, nonGst: true };
  }
  if (!Number.isFinite(amount) || amount <= 0) throw new CreditNoteError(`Enter the ${what} total (taxable value + GST)`);
  const gst = input.gstRupees === undefined || input.gstRupees === null || input.gstRupees === "" ? 0 : toPaise(input.gstRupees);
  if (!Number.isFinite(gst) || gst < 0) throw new CreditNoteError(`Enter the GST in the ${what} (0 if none)`);
  if (gst >= amount) throw new CreditNoteError(`GST (${rs(gst)}) must be less than the ${what} total (${rs(amount)}) — the total includes GST`);
  return { amount, gst, nonGst: false };
}

/** The partner a note is for: a company-direct dealer / distributor (not one buying from another partner). */
async function notePartner(input: { partyType: string; partyId: string }, what: string) {
  if (!["DEALER", "DISTRIBUTOR"].includes(input.partyType) || !mongoose.isValidObjectId(input.partyId)) throw new CreditNoteError("Choose the dealer or distributor");
  const party: any = await getParty(input.partyType as any, input.partyId);
  if (!party) throw new CreditNoteError("Partner not found", 404);
  if (supplierRef(input.partyType as any, party)) throw new CreditNoteError(`${party.name} buys from another partner — that partner gives its ${what}s`);
  return party;
}

export interface PartnerCreditNoteInput {
  partyType: "DEALER" | "DISTRIBUTOR";
  partyId: string;
  date?: string;
  amountRupees: number | string;
  gstRupees?: number | string;
  reason: string;
  against?: string;
  narration?: string;
  /** no GST on this note */
  nonGst?: boolean;
}

export async function issuePartnerCreditNote(user: JWTPayload, input: PartnerCreditNoteInput) {
  await canIssue(user);
  const party = await notePartner(input, "credit note");
  const date = input.date || istDay(new Date());
  if (!YMD.test(date) || date > istDay(new Date())) throw new CreditNoteError("Choose the credit note date (not in the future)");
  const { amount, gst, nonGst } = noteAmounts(input, "credit note");
  if (!PARTNER_CN_REASONS.includes(input.reason)) throw new CreditNoteError("Choose why the credit note is given");
  const narration = String(input.narration || "").trim();
  if (input.reason === "Other" && narration.length < 3) throw new CreditNoteError("Write what the credit note is for");
  const against = String(input.against || "").trim().toUpperCase();
  const reference = await generateFyCode("CREDIT_NOTE", new Date(`${date}T12:00:00+05:30`));
  const entry = await LedgerEntry.create({
    partyType: input.partyType,
    party: oid(input.partyId),
    date: new Date(`${date}T12:00:00+05:30`),
    type: "CREDIT_NOTE",
    reference,
    debit: 0,
    credit: amount,
    cnKind: "MANUAL",
    reason: input.reason,
    gstAmount: gst,
    nonGst,
    against: against || undefined,
    narration: [input.reason, against && `against ${against}`, narration].filter(Boolean).join(" · "),
    createdBy: oid(user.userId),
  });
  await logAudit({ user, action: "CREATE", resource: "CREDIT_NOTE", resourceId: String(entry._id), after: { reference, party: party.name, amount, gst, reason: input.reason, against } });
  await notifyParty(input.partyType, input.partyId, { kind: "PAYMENT", title: `Credit note ${reference}: ${rs(amount)}`, body: `${input.reason}${against ? ` (against ${against})` : ""}. Your account is credited.`, href: "/account" });
  await notifyRoles(["ADMIN", "BUSINESS_HEAD"], { kind: "payment", title: `Credit note ${rs(amount)} to ${party.name}`, body: `${reference} · ${input.reason} · by ${user.name}`, href: "/accounts/credit-notes" }, user.userId);
  return entry;
}

/** A debit note raised on a dealer / distributor: their account is debited (they owe more). */
export async function issuePartnerDebitNote(user: JWTPayload, input: PartnerCreditNoteInput) {
  await canIssue(user, "debit notes");
  const party = await notePartner(input, "debit note");
  const date = input.date || istDay(new Date());
  if (!YMD.test(date) || date > istDay(new Date())) throw new CreditNoteError("Choose the debit note date (not in the future)");
  const { amount, gst, nonGst } = noteAmounts(input, "debit note");
  if (!PARTNER_DN_REASONS.includes(input.reason)) throw new CreditNoteError("Choose why the debit note is raised");
  const narration = String(input.narration || "").trim();
  if (input.reason === "Other" && narration.length < 3) throw new CreditNoteError("Write what the debit note is for");
  const against = String(input.against || "").trim().toUpperCase();
  const reference = await generateFyCode("DEBIT_NOTE", new Date(`${date}T12:00:00+05:30`));
  const entry = await LedgerEntry.create({
    partyType: input.partyType,
    party: oid(input.partyId),
    date: new Date(`${date}T12:00:00+05:30`),
    type: "DEBIT_NOTE",
    reference,
    debit: amount,
    credit: 0,
    cnKind: "MANUAL",
    reason: input.reason,
    gstAmount: gst,
    nonGst,
    against: against || undefined,
    narration: [input.reason, against && `against ${against}`, narration].filter(Boolean).join(" · "),
    createdBy: oid(user.userId),
  });
  await logAudit({ user, action: "CREATE", resource: "DEBIT_NOTE", resourceId: String(entry._id), after: { reference, party: party.name, amount, gst, reason: input.reason, against } });
  await notifyParty(input.partyType, input.partyId, { kind: "PAYMENT", title: `Debit note ${reference}: ${rs(amount)}`, body: `${input.reason}${against ? ` (against ${against})` : ""}. This amount is added to what you owe.`, href: "/account" });
  await notifyRoles(["ADMIN", "BUSINESS_HEAD"], { kind: "payment", title: `Debit note ${rs(amount)} on ${party.name}`, body: `${reference} · ${input.reason} · by ${user.name}`, href: "/accounts/credit-notes" }, user.userId);
  return entry;
}

/** Cancel a hand debit note entered by mistake: a reversing entry takes the amount off the account. */
export async function cancelPartnerDebitNote(user: JWTPayload, id: string, reason: string) {
  await canIssue(user, "debit notes");
  if (!mongoose.isValidObjectId(id)) throw new CreditNoteError("Debit note not found", 404);
  if (String(reason || "").trim().length < 3) throw new CreditNoteError("Say why it is being cancelled");
  const dn: any = await LedgerEntry.findById(id);
  if (!dn || dn.type !== "DEBIT_NOTE") throw new CreditNoteError("Debit note not found", 404);
  if (dn.reversedBy) throw new CreditNoteError("Already cancelled");
  const rev = await LedgerEntry.create({
    partyType: dn.partyType,
    party: dn.party,
    date: new Date(),
    type: "ADJUSTMENT",
    reference: `${dn.reference}-REV`,
    debit: 0,
    credit: dn.debit,
    reversal: true,
    narration: `Debit note ${dn.reference} cancelled · ${String(reason).trim()}`,
    createdBy: oid(user.userId),
  });
  dn.reversedBy = rev.reference;
  await dn.save();
  await logAudit({ user, action: "CANCEL", resource: "DEBIT_NOTE", resourceId: id, after: { reference: dn.reference, amount: dn.debit, reason } });
  await notifyParty(dn.partyType, String(dn.party), { kind: "PAYMENT", title: `Debit note ${dn.reference} cancelled`, body: `${rs(dn.debit)} is taken off what you owe.`, href: "/account" });
  return { ok: true, reversal: rev.reference };
}

/** Cancel a hand credit note entered by mistake: a reversing entry puts the amount back on the account. */
export async function cancelPartnerCreditNote(user: JWTPayload, id: string, reason: string) {
  await canIssue(user);
  if (!mongoose.isValidObjectId(id)) throw new CreditNoteError("Credit note not found", 404);
  if (String(reason || "").trim().length < 3) throw new CreditNoteError("Say why it is being cancelled");
  const cn: any = await LedgerEntry.findById(id);
  if (!cn || cn.type !== "CREDIT_NOTE" || cn.cnKind !== "MANUAL") throw new CreditNoteError("Only a credit note given by hand can be cancelled here", 404);
  if (cn.reversedBy) throw new CreditNoteError("Already cancelled");
  const rev = await LedgerEntry.create({
    partyType: cn.partyType,
    party: cn.party,
    date: new Date(),
    type: "ADJUSTMENT",
    reference: `${cn.reference}-REV`,
    debit: cn.credit,
    credit: 0,
    reversal: true,
    narration: `Credit note ${cn.reference} cancelled · ${String(reason).trim()}`,
    createdBy: oid(user.userId),
  });
  cn.reversedBy = rev.reference;
  await cn.save();
  await logAudit({ user, action: "CANCEL", resource: "CREDIT_NOTE", resourceId: id, after: { reference: cn.reference, amount: cn.credit, reason } });
  return { ok: true, reversal: rev.reference };
}

/** Both sides: credit / debit notes given to partners, credit notes received from suppliers, debit notes raised on suppliers. */
export async function creditNoteRegister(q: { from?: string; to?: string }) {
  const f: any = { type: "CREDIT_NOTE", book: null };
  if (q.from && q.to && YMD.test(q.from) && YMD.test(q.to)) {
    const { start, end } = istRange(q.from, q.to);
    f.date = { $gte: start, $lte: end };
  }
  const [given, received, debits, supplierDebits, supplierDebitsIn] = await Promise.all([
    LedgerEntry.find(f).sort({ date: -1, createdAt: -1 }).limit(500).lean(),
    supplierCreditNotes(q),
    LedgerEntry.find({ ...f, type: "DEBIT_NOTE" }).sort({ date: -1, createdAt: -1 }).limit(500).lean(),
    supplierCreditNotes(q, "DEBIT_NOTE"),
    supplierCreditNotes(q, "DEBIT_NOTE_IN"),
  ]);
  const all = [...given, ...debits] as any[];
  const ids = (t: string) => [...new Set(all.filter((g: any) => g.partyType === t).map((g: any) => String(g.party)))].map(oid);
  const [ds, dts] = await Promise.all([Dealer.find({ _id: { $in: ids("DEALER") } }).select("name dealerCode").lean(), Distributor.find({ _id: { $in: ids("DISTRIBUTOR") } }).select("name distributorCode").lean()]);
  const names = new Map<string, string>([...ds.map((d: any) => [String(d._id), d.name] as [string, string]), ...dts.map((d: any) => [String(d._id), d.name] as [string, string])]);
  const givenRows = given.map((g: any) => ({
    _id: g._id,
    date: istDay(g.date),
    reference: g.reference,
    partyType: g.partyType,
    party: g.party,
    partyName: names.get(String(g.party)) || "Partner",
    amount: g.credit,
    gst: g.gstAmount || 0,
    nonGst: !!g.nonGst,
    reason: g.reason || (g.deliveryOrder ? "Short delivery (GRN)" : g.narration?.includes("ommission") ? "Target commission" : g.narration || ""),
    against: g.against || "",
    manual: g.cnKind === "MANUAL",
    cancelled: !!g.reversedBy,
  }));
  const debitRows = (debits as any[]).map((g) => ({
    _id: g._id,
    date: istDay(g.date),
    reference: g.reference,
    partyType: g.partyType,
    party: g.party,
    partyName: names.get(String(g.party)) || "Partner",
    amount: g.debit,
    gst: g.gstAmount || 0,
    nonGst: !!g.nonGst,
    reason: g.reason || g.narration || "",
    against: g.against || "",
    manual: true,
    cancelled: !!g.reversedBy,
  }));
  const live = givenRows.filter((r) => !r.cancelled);
  const liveDebits = debitRows.filter((r) => !r.cancelled);
  const liveReceived = received.filter((r: any) => r.status === "ACTIVE");
  const liveSupplierDebits = supplierDebits.filter((r: any) => r.status === "ACTIVE");
  const liveSupplierDebitsIn = supplierDebitsIn.filter((r: any) => r.status === "ACTIVE");
  return {
    given: givenRows,
    received,
    debitNotes: debitRows,
    supplierDebitNotes: supplierDebits,
    supplierDebitNotesIn: supplierDebitsIn,
    totals: {
      given: live.reduce((s, r) => s + r.amount, 0),
      givenGst: live.reduce((s, r) => s + r.gst, 0),
      received: liveReceived.reduce((s: number, r: any) => s + r.amount, 0),
      receivedGst: liveReceived.reduce((s: number, r: any) => s + (r.gstAmount || 0), 0),
      debitNotes: liveDebits.reduce((s, r) => s + r.amount, 0),
      debitNotesGst: liveDebits.reduce((s, r) => s + r.gst, 0),
      supplierDebitNotes: liveSupplierDebits.reduce((s: number, r: any) => s + r.amount, 0),
      supplierDebitNotesGst: liveSupplierDebits.reduce((s: number, r: any) => s + (r.gstAmount || 0), 0),
      supplierDebitNotesIn: liveSupplierDebitsIn.reduce((s: number, r: any) => s + r.amount, 0),
      supplierDebitNotesInGst: liveSupplierDebitsIn.reduce((s: number, r: any) => s + (r.gstAmount || 0), 0),
    },
  };
}
