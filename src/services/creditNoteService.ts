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

/**
 * Credit notes given to dealers / distributors by hand (defect, rate difference, scheme, goods
 * returned…). The note is a credit on the partner's account: they owe that much less. GST in it
 * is kept for the GST return. A note entered by mistake is cancelled by a reversing entry, so the
 * account history stays complete.
 */
export class CreditNoteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const PARTNER_CN_REASONS = ["Defective / damaged vehicle or part", "Rate difference", "Scheme / discount", "Goods returned", "Warranty claim", "Short supply", "Other"];

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const toPaise = (r: any) => Math.round(Number(r) * 100);
const rs = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

async function canIssue(user: JWTPayload) {
  if (!(await hasPermission(user.role, "ledger.manage"))) throw new CreditNoteError("Only Accounts can give credit notes", 403);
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
}

export async function issuePartnerCreditNote(user: JWTPayload, input: PartnerCreditNoteInput) {
  await canIssue(user);
  if (!["DEALER", "DISTRIBUTOR"].includes(input.partyType) || !mongoose.isValidObjectId(input.partyId)) throw new CreditNoteError("Choose the dealer or distributor");
  const party: any = await getParty(input.partyType, input.partyId);
  if (!party) throw new CreditNoteError("Partner not found", 404);
  if (supplierRef(input.partyType, party)) throw new CreditNoteError(`${party.name} buys from another partner — that partner gives its credit notes`);
  const date = input.date || istDay(new Date());
  if (!YMD.test(date) || date > istDay(new Date())) throw new CreditNoteError("Choose the credit note date (not in the future)");
  const amount = toPaise(input.amountRupees);
  if (!Number.isFinite(amount) || amount <= 0) throw new CreditNoteError("Enter the credit note amount (with GST)");
  const gst = input.gstRupees === undefined || input.gstRupees === "" ? 0 : toPaise(input.gstRupees);
  if (!Number.isFinite(gst) || gst < 0 || gst >= amount) throw new CreditNoteError("GST in the credit note must be less than its total");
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
    against: against || undefined,
    narration: [input.reason, against && `against ${against}`, narration].filter(Boolean).join(" · "),
    createdBy: oid(user.userId),
  });
  await logAudit({ user, action: "CREATE", resource: "CREDIT_NOTE", resourceId: String(entry._id), after: { reference, party: party.name, amount, gst, reason: input.reason, against } });
  await notifyParty(input.partyType, input.partyId, { kind: "PAYMENT", title: `Credit note ${reference}: ${rs(amount)}`, body: `${input.reason}${against ? ` (against ${against})` : ""}. Your account is credited.`, href: "/account" });
  await notifyRoles(["ADMIN", "BUSINESS_HEAD"], { kind: "payment", title: `Credit note ${rs(amount)} to ${party.name}`, body: `${reference} · ${input.reason} · by ${user.name}`, href: "/accounts/credit-notes" }, user.userId);
  return entry;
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

/** Both sides: credit notes given to partners and credit notes received from suppliers. */
export async function creditNoteRegister(q: { from?: string; to?: string }) {
  const f: any = { type: "CREDIT_NOTE", book: null };
  if (q.from && q.to && YMD.test(q.from) && YMD.test(q.to)) {
    const { start, end } = istRange(q.from, q.to);
    f.date = { $gte: start, $lte: end };
  }
  const [given, received] = await Promise.all([LedgerEntry.find(f).sort({ date: -1, createdAt: -1 }).limit(500).lean(), supplierCreditNotes(q)]);
  const { Dealer } = await import("@/models/Dealer");
  const { Distributor } = await import("@/models/Distributor");
  const ids = (t: string) => [...new Set(given.filter((g: any) => g.partyType === t).map((g: any) => String(g.party)))].map(oid);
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
    reason: g.reason || (g.deliveryOrder ? "Short delivery (GRN)" : g.narration?.includes("ommission") ? "Target commission" : g.narration || ""),
    against: g.against || "",
    manual: g.cnKind === "MANUAL",
    cancelled: !!g.reversedBy,
  }));
  const live = givenRows.filter((r) => !r.cancelled);
  const liveReceived = received.filter((r: any) => r.status === "ACTIVE");
  return {
    given: givenRows,
    received,
    totals: {
      given: live.reduce((s, r) => s + r.amount, 0),
      givenGst: live.reduce((s, r) => s + r.gst, 0),
      received: liveReceived.reduce((s: number, r: any) => s + r.amount, 0),
      receivedGst: liveReceived.reduce((s: number, r: any) => s + (r.gstAmount || 0), 0),
    },
  };
}
