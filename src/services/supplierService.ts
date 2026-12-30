import mongoose from "mongoose";
import { JWTPayload } from "@/types";
import { Supplier } from "@/models/Supplier";
import { Purchase } from "@/models/Purchase";
import { SupplierEntry, ISupplierEntry } from "@/models/SupplierEntry";
import { MoneyAccount } from "@/models/Accounts";
import { withTransaction } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { generateFyCode } from "@/lib/codeGenerator";
import { istDay, YMD } from "@/lib/accounting";
import { accountBalances, assertCashHolder, openAccount, payDate } from "./accountsService";

/**
 * Supplier accounts (creditors): payments to suppliers, credit notes received from them, debit
 * notes we raise on them and opening balances, set against the supplier's bills (purchases) oldest
 * first — or kept "on account" until Accounts sets them against bills.
 */
export class SupplierError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const toPaise = (r: any) => Math.round(Number(r) * 100);
const rs = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const today = () => istDay(new Date());
const BANK_MODES = ["UPI", "NEFT", "RTGS", "IMPS", "CHEQUE"] as const;
const paidOn = (p: any) => (p.payments || []).reduce((s: number, x: any) => s + x.amount, 0);
const used = (e: any) => (e.allocations || []).reduce((s: number, a: any) => s + a.amount, 0);
/** entry types that reduce what we owe and are set against bills */
const SETTLING = ["PAYMENT", "CREDIT_NOTE", "DEBIT_NOTE"];
const NOTE_LABEL: Record<string, string> = { PAYMENT: "payment", CREDIT_NOTE: "credit note", DEBIT_NOTE: "debit note" };

async function canManage(user: JWTPayload) {
  if (!(await hasPermission(user.role, "accounts.manage"))) throw new SupplierError("Only Accounts can record supplier payments and credit notes", 403);
}

async function supplierOf(id: string) {
  if (!mongoose.isValidObjectId(id)) throw new SupplierError("Choose the supplier");
  const s: any = await Supplier.findById(id).lean();
  if (!s) throw new SupplierError("Supplier not found", 404);
  return s;
}

/** entry types that add to what we owe (paid like a bill) */
const OWED = ["OPENING", "DEBIT_NOTE_IN"];

/** Unpaid bills of a supplier, oldest first: opening balance, then purchases and the supplier's debit notes by date. */
async function unpaidBills(supplierId: any, session?: any) {
  const [openings, purchases] = await Promise.all([
    SupplierEntry.find({ supplier: supplierId, type: { $in: OWED }, status: "ACTIVE" }).session(session ?? null),
    Purchase.find({ supplier: supplierId, paymentStatus: { $ne: "PAID" } })
      .sort({ invoiceDate: 1, createdAt: 1 })
      .session(session ?? null),
  ]);
  return [
    ...openings
      .filter((o: any) => o.amount - (o.settled || 0) > 0)
      .map((o: any) => ({ kind: (o.type === "OPENING" ? "OPENING" : "NOTE") as "OPENING" | "NOTE", doc: o, date: o.date, due: o.amount - (o.settled || 0) })),
    ...purchases.map((p: any) => ({ kind: "PURCHASE" as const, doc: p, date: istDay(p.invoiceDate), due: p.totalAmount - paidOn(p) })).filter((b) => b.due > 0),
  ].sort((a, b) => (a.kind === "OPENING" ? 0 : 1) - (b.kind === "OPENING" ? 0 : 1) || a.date.localeCompare(b.date));
}

/** Set what is left of a payment / credit note against unpaid bills (a chosen bill first). */
async function allocate(entry: any, session: any, preferPurchase?: string | null) {
  let left = entry.amount - used(entry);
  if (left <= 0) return;
  const bills = await unpaidBills(entry.supplier, session);
  if (preferPurchase) bills.sort((a, b) => (a.kind === "PURCHASE" && String(a.doc._id) === preferPurchase ? -1 : b.kind === "PURCHASE" && String(b.doc._id) === preferPurchase ? 1 : 0));
  const acct: any = entry.account ? await MoneyAccount.findById(entry.account).select("kind").lean() : null;
  for (const b of bills) {
    if (left <= 0) break;
    const amt = Math.min(left, b.due);
    if (b.kind === "OPENING" || b.kind === "NOTE") {
      b.doc.settled = (b.doc.settled || 0) + amt;
      await b.doc.save({ session });
      entry.allocations.push({ opening: b.doc._id, amount: amt });
    } else {
      const p = b.doc;
      p.payments.push({
        amount: amt,
        date: new Date(`${entry.date}T12:00:00+05:30`),
        mode: entry.type === "CREDIT_NOTE" ? "CREDIT_NOTE" : entry.type === "DEBIT_NOTE" ? "DEBIT_NOTE" : acct?.kind === "CASH" ? "CASH" : "BANK",
        reference:
          entry.type === "CREDIT_NOTE" ? `${entry.code} · CN ${entry.supplierRef || ""}`.trim() : entry.type === "DEBIT_NOTE" ? `${entry.code} · debit note` : `${entry.code}${entry.utr ? ` · ${entry.utr}` : ""}`,
        account: null, // the cash moves once, on the supplier payment itself
        byName: entry.byName,
        entry: entry._id,
      } as any);
      p.paymentStatus = paidOn(p) >= p.totalAmount ? "PAID" : "PARTIAL";
      await p.save({ session });
      entry.allocations.push({ purchase: p._id, amount: amt });
    }
    left -= amt;
  }
  await entry.save({ session });
}

/** Use any advance / unused credit or debit note of a supplier on its unpaid bills (after a new bill or opening). Entries kept on account are left alone. */
export async function settleSupplier(supplierId: any, session?: any) {
  const run = async (s: any) => {
    const entries = await SupplierEntry.find({ supplier: supplierId, type: { $in: SETTLING }, status: "ACTIVE", onAccount: { $ne: true } })
      .sort({ date: 1, createdAt: 1 })
      .session(s ?? null);
    for (const e of entries) if (e.amount - used(e) > 0) await allocate(e, s);
  };
  return session ? run(session) : withTransaction(run);
}

/** Undo how an entry was set against bills (used when it is cancelled). */
async function unallocate(entry: any, session: any) {
  for (const a of entry.allocations || []) {
    if (a.purchase) {
      const p: any = await Purchase.findById(a.purchase).session(session ?? null);
      if (!p) continue;
      p.payments = p.payments.filter((x: any) => String(x.entry || "") !== String(entry._id));
      const paid = paidOn(p);
      p.paymentStatus = paid <= 0 ? "UNPAID" : paid >= p.totalAmount ? "PAID" : "PARTIAL";
      await p.save({ session });
    } else if (a.opening) {
      await SupplierEntry.updateOne({ _id: a.opening }, { $inc: { settled: -a.amount } }, { session });
    }
  }
  entry.allocations = [];
}

function checkPurchase(p: any, supplierId: string) {
  if (!p) throw new SupplierError("Bill not found", 404);
  if (String(p.supplier) !== String(supplierId)) throw new SupplierError("That bill is from another supplier");
}

/* ------------------------------------------------------------------ */
/* Payments                                                            */
/* ------------------------------------------------------------------ */

export interface SupplierPaymentInput {
  supplierId: string;
  amountRupees: number | string;
  date?: string;
  accountId: string;
  mode?: string;
  utr?: string;
  purchaseId?: string | null;
  /** keep the money on account: do not set it against any bill now */
  onAccount?: boolean;
  narration?: string;
}

/** "ON_ACCOUNT" in the bill picker, or an explicit flag */
const isOnAccount = (input: { onAccount?: any; purchaseId?: any }) => input.onAccount === true || input.onAccount === "true" || input.purchaseId === "ON_ACCOUNT";

/** Money paid to a supplier: out of a cash / bank account, set against the oldest bills (or the chosen one). */
export async function recordSupplierPayment(user: JWTPayload, input: SupplierPaymentInput) {
  await canManage(user);
  const supplier = await supplierOf(input.supplierId);
  const date = payDate(input.date);
  const amount = toPaise(input.amountRupees);
  if (!Number.isFinite(amount) || amount <= 0) throw new SupplierError("Enter the amount paid");
  const a: any = await openAccount(input.accountId, date);
  assertCashHolder(user, a);
  const mode = a.kind === "CASH" ? "CASH" : String(input.mode || "").toUpperCase();
  if (a.kind !== "CASH" && !(BANK_MODES as readonly string[]).includes(mode)) throw new SupplierError("Choose how it was paid: UPI, NEFT, RTGS, IMPS or cheque");
  const utr = String(input.utr || "").trim().toUpperCase();
  if (a.kind !== "CASH" && utr.length < 4) throw new SupplierError(mode === "CHEQUE" ? "Enter the cheque number" : "Enter the UTR / transaction reference");
  if (utr && (await SupplierEntry.exists({ type: "PAYMENT", status: "ACTIVE", utr, account: a._id }))) throw new SupplierError(`Reference ${utr} is already entered for a supplier payment from ${a.name}`, 409);
  if (a.kind === "CASH") {
    const bal = (await accountBalances(date)).find((x: any) => String(x._id) === String(a._id))?.balance || 0;
    if (amount > bal) throw new SupplierError(`${a.name} has only ${rs(bal)} on ${date}`);
  }
  const onAccount = isOnAccount(input);
  const purchaseId = onAccount ? null : input.purchaseId || null;
  if (purchaseId) checkPurchase(await Purchase.findById(purchaseId).select("supplier").lean(), input.supplierId);
  const code = await generateFyCode("SUPPLIER_PAYMENT", new Date(`${date}T12:00:00+05:30`));
  const entry = await withTransaction(async (session) => {
    const [e] = await SupplierEntry.create(
      [{ code, supplier: supplier._id, type: "PAYMENT", date, amount, mode, account: a._id, utr: utr || undefined, onAccount, narration: String(input.narration || "").trim() || undefined, allocations: [], createdBy: oid(user.userId), byName: user.name }],
      { session }
    );
    if (!onAccount) await allocate(e, session, purchaseId);
    return e;
  });
  const advance = entry.amount - used(entry);
  await logAudit({ user, action: "PAYMENT", resource: "SUPPLIER_PAYMENT", resourceId: String(entry._id), after: { code, supplier: supplier.name, amount, account: a.name, mode, utr, advance, onAccount } });
  const { notifyRoles } = await import("./notificationService");
  await notifyRoles(["ADMIN", "BUSINESS_HEAD"], { kind: "payment", title: `Paid ${supplier.name} ${rs(amount)}`, body: `${code} from ${a.name} (${mode}${utr ? ` ${utr}` : ""}) by ${user.name}${onAccount ? " · kept on account" : advance > 0 ? ` · ${rs(advance)} kept as advance` : ""}.`, href: `/suppliers/${supplier._id}` }, user.userId);
  return { entry, advance, onAccount };
}

/* ------------------------------------------------------------------ */
/* Credit notes received from suppliers                                */
/* ------------------------------------------------------------------ */

export const SUPPLIER_CN_REASONS = ["Defective / damaged goods", "Short supply", "Rate difference", "Scheme / discount", "Goods returned", "Warranty claim", "Other"];

export interface SupplierCreditNoteInput {
  supplierId: string;
  supplierRef: string;
  date?: string;
  amountRupees: number | string;
  gstRupees?: number | string;
  reason: string;
  purchaseId?: string | null;
  onAccount?: boolean;
  nonGst?: boolean;
  narration?: string;
}

/** Amount (with GST) and the GST in it, checked. */
function noteAmounts(input: { amountRupees: any; gstRupees?: any; nonGst?: any }, what: string) {
  const amount = toPaise(input.amountRupees);
  if (input.nonGst === true || input.nonGst === "true") {
    if (!Number.isFinite(amount) || amount <= 0) throw new SupplierError(`Enter the ${what} amount`);
    if (input.gstRupees && Number(input.gstRupees) > 0) throw new SupplierError(`A non-GST ${what} cannot have GST in it`);
    return { amount, gst: 0, nonGst: true };
  }
  if (!Number.isFinite(amount) || amount <= 0) throw new SupplierError(`Enter the ${what} total (taxable value + GST)`);
  const gst = input.gstRupees === undefined || input.gstRupees === null || input.gstRupees === "" ? 0 : toPaise(input.gstRupees);
  if (!Number.isFinite(gst) || gst < 0) throw new SupplierError(`Enter the GST in the ${what} (0 if none)`);
  if (gst >= amount) throw new SupplierError(`GST (${rs(gst)}) must be less than the ${what} total (${rs(amount)}) — the total includes GST`);
  return { amount, gst, nonGst: false };
}

/** A credit note the supplier gave us: reduces what we owe, set against the bill it is for (or the oldest). */
export async function recordSupplierCreditNote(user: JWTPayload, input: SupplierCreditNoteInput) {
  await canManage(user);
  const supplier = await supplierOf(input.supplierId);
  const date = input.date || today();
  if (!YMD.test(date) || date > today()) throw new SupplierError("Choose the credit note date (not in the future)");
  const supplierRef = String(input.supplierRef || "").trim().toUpperCase();
  if (supplierRef.length < 2) throw new SupplierError("Enter the supplier's credit note number");
  if (await SupplierEntry.exists({ supplier: supplier._id, type: "CREDIT_NOTE", status: "ACTIVE", supplierRef })) throw new SupplierError(`Credit note ${supplierRef} from ${supplier.name} is already entered`, 409);
  const { amount, gst, nonGst } = noteAmounts(input, "credit note");
  if (!SUPPLIER_CN_REASONS.includes(input.reason)) throw new SupplierError("Choose why the credit note was given");
  if (input.reason === "Other" && String(input.narration || "").trim().length < 3) throw new SupplierError("Write what the credit note is for");
  const onAccount = isOnAccount(input);
  const purchase = await billFor(onAccount ? null : input.purchaseId, input.supplierId, date, "credit note");
  const code = await generateFyCode("SUPPLIER_CREDIT_NOTE", new Date(`${date}T12:00:00+05:30`));
  const entry = await withTransaction(async (session) => {
    const [e] = await SupplierEntry.create(
      [{ code, supplier: supplier._id, type: "CREDIT_NOTE", date, amount, gstAmount: gst, nonGst, supplierRef, reason: input.reason, purchase: purchase?._id || null, onAccount, narration: String(input.narration || "").trim() || undefined, allocations: [], createdBy: oid(user.userId), byName: user.name }],
      { session }
    );
    if (!onAccount) await allocate(e, session, purchase ? String(purchase._id) : null);
    return e;
  });
  const unused = entry.amount - used(entry);
  await logAudit({ user, action: "CREATE", resource: "CREDIT_NOTE", resourceId: String(entry._id), after: { code, supplier: supplier.name, supplierRef, amount, gst, reason: input.reason, against: purchase?.purchaseCode, unused, onAccount } });
  return { entry, unused, onAccount };
}

/** The bill a note is for (optional): same supplier, not dated after the note. */
async function billFor(purchaseId: any, supplierId: string, date: string, what: string) {
  if (!purchaseId || purchaseId === "ON_ACCOUNT") return null;
  if (!mongoose.isValidObjectId(purchaseId)) throw new SupplierError("Bill not found", 404);
  const purchase: any = await Purchase.findById(purchaseId).select("supplier invoiceDate purchaseCode invoiceNumber").lean();
  checkPurchase(purchase, supplierId);
  if (date < istDay(purchase.invoiceDate)) throw new SupplierError(`The ${what} date is before the bill it is for (${istDay(purchase.invoiceDate)})`);
  return purchase;
}

/* ------------------------------------------------------------------ */
/* Debit notes raised on suppliers                                     */
/* ------------------------------------------------------------------ */

export const SUPPLIER_DN_REASONS = ["Goods returned to supplier", "Defective / damaged goods", "Short supply", "Rate billed higher than agreed", "Warranty claim", "Freight / other charges recoverable", "Other"];

export interface SupplierDebitNoteInput {
  supplierId: string;
  date?: string;
  amountRupees: number | string;
  gstRupees?: number | string;
  reason: string;
  purchaseId?: string | null;
  onAccount?: boolean;
  /** the supplier's acknowledgement / their credit note number, if any */
  supplierRef?: string;
  narration?: string;
}

/** A debit note we raise on a supplier: our own document (JKSDN); reduces what we owe, set against the bill it is for (or the oldest). */
export async function recordSupplierDebitNote(user: JWTPayload, input: SupplierDebitNoteInput) {
  await canManage(user);
  const supplier = await supplierOf(input.supplierId);
  const date = input.date || today();
  if (!YMD.test(date) || date > today()) throw new SupplierError("Choose the debit note date (not in the future)");
  const { amount, gst, nonGst } = noteAmounts(input, "debit note");
  if (!SUPPLIER_DN_REASONS.includes(input.reason)) throw new SupplierError("Choose why the debit note is raised");
  const narration = String(input.narration || "").trim();
  if (input.reason === "Other" && narration.length < 3) throw new SupplierError("Write what the debit note is for");
  const onAccount = isOnAccount(input);
  const purchase = await billFor(onAccount ? null : input.purchaseId, input.supplierId, date, "debit note");
  const supplierRef = String(input.supplierRef || "").trim().toUpperCase() || undefined;
  const code = await generateFyCode("SUPPLIER_DEBIT_NOTE", new Date(`${date}T12:00:00+05:30`));
  const entry = await withTransaction(async (session) => {
    const [e] = await SupplierEntry.create(
      [{ code, supplier: supplier._id, type: "DEBIT_NOTE", date, amount, gstAmount: gst, nonGst, supplierRef, reason: input.reason, purchase: purchase?._id || null, onAccount, narration: narration || undefined, allocations: [], createdBy: oid(user.userId), byName: user.name }],
      { session }
    );
    if (!onAccount) await allocate(e, session, purchase ? String(purchase._id) : null);
    return e;
  });
  const unused = entry.amount - used(entry);
  await logAudit({ user, action: "CREATE", resource: "DEBIT_NOTE", resourceId: String(entry._id), after: { code, supplier: supplier.name, amount, gst, reason: input.reason, against: purchase?.purchaseCode, unused, onAccount } });
  const { notifyRoles } = await import("./notificationService");
  await notifyRoles(["ADMIN", "BUSINESS_HEAD"], { kind: "payment", title: `Debit note ${rs(amount)} on ${supplier.name}`, body: `${code} · ${input.reason}${purchase ? ` · bill ${purchase.purchaseCode}` : ""} · by ${user.name}`, href: `/suppliers/${supplier._id}` }, user.userId);
  return { entry, unused, onAccount };
}

/* ------------------------------------------------------------------ */
/* Debit notes the supplier sends us                                   */
/* ------------------------------------------------------------------ */

export const SUPPLIER_DN_IN_REASONS = ["Rate difference — billed short", "Price increase", "Freight / transport charges", "Loading / packing charges", "Interest on late payment", "Other charges", "Other"];

/**
 * A debit note the supplier sent us (their document, their number): it adds to what we owe, like a
 * small bill. Advances and unused credit notes are set against it at once; later payments pay it
 * oldest first with the bills. Its GST is input tax we can claim.
 */
export async function recordSupplierDebitNoteIn(user: JWTPayload, input: SupplierDebitNoteInput) {
  await canManage(user);
  const supplier = await supplierOf(input.supplierId);
  const date = input.date || today();
  if (!YMD.test(date) || date > today()) throw new SupplierError("Choose the date on the supplier's debit note (not in the future)");
  const supplierRef = String(input.supplierRef || "").trim().toUpperCase();
  if (supplierRef.length < 2) throw new SupplierError("Enter the supplier's debit note number");
  const { amount, gst, nonGst } = noteAmounts(input, "debit note");
  if (!SUPPLIER_DN_IN_REASONS.includes(input.reason)) throw new SupplierError("Choose what the supplier's debit note is for");
  const narration = String(input.narration || "").trim();
  if (input.reason === "Other" && narration.length < 3) throw new SupplierError("Write what the debit note is for");
  const dup = await SupplierEntry.exists({ supplier: supplier._id, type: "DEBIT_NOTE_IN", supplierRef, status: "ACTIVE" });
  if (dup) throw new SupplierError(`Debit note ${supplierRef} from ${supplier.name} is already entered`, 409);
  const purchase = await billFor(input.purchaseId, input.supplierId, date, "debit note");
  const code = await generateFyCode("SUPPLIER_DN_IN", new Date(`${date}T12:00:00+05:30`));
  const entry = await withTransaction(async (session) => {
    const [e] = await SupplierEntry.create(
      [{ code, supplier: supplier._id, type: "DEBIT_NOTE_IN", date, amount, gstAmount: gst, nonGst, supplierRef, reason: input.reason, purchase: purchase?._id || null, narration: narration || undefined, allocations: [], settled: 0, createdBy: oid(user.userId), byName: user.name }],
      { session }
    );
    // an advance / unused credit note already with the supplier pays it now
    await settleSupplier(supplier._id, session);
    return e;
  });
  const fresh: any = await SupplierEntry.findById(entry._id).lean();
  const due = fresh.amount - (fresh.settled || 0);
  await logAudit({ user, action: "CREATE", resource: "DEBIT_NOTE", resourceId: String(entry._id), after: { code, from: "SUPPLIER", supplier: supplier.name, supplierRef, amount, gst, reason: input.reason, against: purchase?.purchaseCode, due } });
  return { entry: fresh, due, paidFromAdvance: fresh.settled || 0 };
}

/* ------------------------------------------------------------------ */
/* On account <-> set against bills                                    */
/* ------------------------------------------------------------------ */

/**
 * Change how a payment / credit note / debit note is used:
 *  - { to: "BILLS", purchaseId? } sets it against the chosen bill first, then the oldest
 *  - { to: "ON_ACCOUNT" } takes it off its bills and keeps it on account
 * Money freed from bills may then settle them from other unused entries.
 */
export async function setSupplierEntryUse(user: JWTPayload, id: string, input: { to: "BILLS" | "ON_ACCOUNT"; purchaseId?: string | null }) {
  await canManage(user);
  if (!mongoose.isValidObjectId(id)) throw new SupplierError("Entry not found", 404);
  if (!["BILLS", "ON_ACCOUNT"].includes(input?.to)) throw new SupplierError("Choose: set against bills, or keep on account");
  const out = await withTransaction(async (session) => {
    const e: any = await SupplierEntry.findById(id).session(session ?? null);
    if (!e || !SETTLING.includes(e.type)) throw new SupplierError("Entry not found", 404);
    if (e.status === "CANCELLED") throw new SupplierError("This entry is cancelled");
    const what = NOTE_LABEL[e.type];
    if (input.to === "ON_ACCOUNT") {
      if (e.onAccount && !used(e)) throw new SupplierError(`This ${what} is already on account`);
      await unallocate(e, session);
      e.onAccount = true;
      await e.save({ session });
      // other advances may now pay the bills this one was on (on-account entries are skipped)
      await settleSupplier(e.supplier, session);
    } else {
      const purchase = input.purchaseId ? await billFor(input.purchaseId, String(e.supplier), "9999-12-31", what) : null;
      if (!e.onAccount && e.amount - used(e) <= 0 && !purchase) throw new SupplierError(`This ${what} is already fully set against bills`);
      if (purchase) {
        // move it onto the chosen bill: undo its current setting first
        await unallocate(e, session);
      }
      e.onAccount = false;
      await allocate(e, session, purchase ? String(purchase._id) : null);
      // freed bills (if it moved) can take other advances
      if (purchase) await settleSupplier(e.supplier, session);
    }
    return e;
  });
  const fresh: any = await SupplierEntry.findById(id).lean();
  const unused = fresh.amount - used(fresh);
  await logAudit({ user, action: "UPDATE", resource: out.type === "PAYMENT" ? "SUPPLIER_PAYMENT" : out.type === "DEBIT_NOTE" ? "DEBIT_NOTE" : "CREDIT_NOTE", resourceId: id, after: { code: out.code, to: input.to, purchaseId: input.purchaseId || null, setAgainst: used(fresh), unused } });
  return { entry: fresh, setAgainst: used(fresh), unused };
}

/* ------------------------------------------------------------------ */
/* Opening balance                                                     */
/* ------------------------------------------------------------------ */

/** What was owed to a supplier before the software (one per supplier; changeable until something is paid on it). */
export async function setSupplierOpening(user: JWTPayload, input: { supplierId: string; amountRupees: number | string; date: string; note?: string }) {
  await canManage(user);
  const supplier = await supplierOf(input.supplierId);
  if (!YMD.test(input.date || "") || input.date > today()) throw new SupplierError("Choose the date of the opening balance");
  const amount = toPaise(input.amountRupees);
  if (!Number.isFinite(amount) || amount < 0) throw new SupplierError("Enter the amount owed (0 to remove it)");
  const existing: any = await SupplierEntry.findOne({ supplier: supplier._id, type: "OPENING", status: "ACTIVE" });
  if (existing && (existing.settled || 0) > 0) {
    if (amount < existing.settled) throw new SupplierError(`${rs(existing.settled)} is already paid against the opening balance — it cannot be less than that`);
  }
  let out: any;
  if (existing) {
    if (amount === 0) {
      existing.status = "CANCELLED";
      existing.cancelReason = "Opening balance removed";
    } else {
      existing.amount = amount;
      existing.date = input.date;
      existing.narration = String(input.note || "").trim() || existing.narration;
    }
    out = await existing.save();
  } else {
    if (amount === 0) throw new SupplierError("Enter the amount owed");
    out = await SupplierEntry.create({ code: await generateFyCode("SUPPLIER_OPENING", new Date(`${input.date}T12:00:00+05:30`)), supplier: supplier._id, type: "OPENING", date: input.date, amount, narration: String(input.note || "").trim() || undefined, allocations: [], createdBy: oid(user.userId), byName: user.name });
  }
  if (amount > 0) await settleSupplier(supplier._id);
  await logAudit({ user, action: existing ? "UPDATE" : "CREATE", resource: "SUPPLIER_PAYMENT", resourceId: String(out._id), before: existing ? { amount: existing.amount } : undefined, after: { supplier: supplier.name, opening: amount, date: input.date } });
  return out;
}

/* ------------------------------------------------------------------ */
/* Cancel                                                              */
/* ------------------------------------------------------------------ */

/** Cancel a supplier payment, credit note or debit note entered by mistake (its setting against bills is undone). */
export async function cancelSupplierEntry(user: JWTPayload, id: string, reason: string) {
  await canManage(user);
  if (!mongoose.isValidObjectId(id)) throw new SupplierError("Entry not found", 404);
  if (String(reason || "").trim().length < 3) throw new SupplierError("Say why it is being cancelled");
  const out = await withTransaction(async (session) => {
    const e: any = await SupplierEntry.findById(id).session(session ?? null);
    if (!e || e.type === "OPENING") throw new SupplierError("Entry not found", 404);
    if (e.status === "CANCELLED") throw new SupplierError("Already cancelled");
    if (e.type === "DEBIT_NOTE_IN") {
      // payments / notes set against the supplier's debit note go back to unused (then onto other bills)
      const users: any[] = await SupplierEntry.find({ "allocations.opening": e._id }).session(session ?? null);
      for (const u of users) {
        u.allocations = u.allocations.filter((a: any) => String(a.opening || "") !== String(e._id));
        await u.save({ session });
      }
      e.settled = 0;
    }
    await unallocate(e, session);
    e.status = "CANCELLED";
    e.cancelReason = String(reason).trim();
    await e.save({ session });
    // money left on the account may now settle other bills
    await settleSupplier(e.supplier, session);
    return e;
  });
  await logAudit({ user, action: "CANCEL", resource: out.type === "PAYMENT" ? "SUPPLIER_PAYMENT" : out.type.startsWith("DEBIT_NOTE") ? "DEBIT_NOTE" : "CREDIT_NOTE", resourceId: id, after: { code: out.code, type: out.type, amount: out.amount, reason } });
  return out;
}

/* ------------------------------------------------------------------ */
/* Statement & registers                                               */
/* ------------------------------------------------------------------ */

/** A supplier's account: bills, payments, credit notes, running balance (what we owe). */
export async function supplierStatement(supplierId: string, from?: string, to?: string) {
  const supplier = await supplierOf(supplierId);
  const sid = supplier._id;
  const [purchases, entries, accounts] = await Promise.all([
    Purchase.find({ supplier: sid }).select("purchaseCode invoiceNumber invoiceDate totalAmount payments paymentStatus createdAt").lean(),
    SupplierEntry.find({ supplier: sid, status: "ACTIVE" }).lean(),
    MoneyAccount.find().select("name").lean(),
  ]);
  const acctName = new Map(accounts.map((a: any) => [String(a._id), a.name]));
  const rows: any[] = [];
  for (const e of entries as any[]) {
    if (e.type === "OPENING") rows.push({ date: e.date, at: +new Date(e.createdAt), kind: "OPENING", reference: e.code, detail: e.narration || "Owed before the software", credit: e.amount, debit: 0, id: String(e._id) });
    else if (e.type === "PAYMENT")
      rows.push({ date: e.date, at: +new Date(e.createdAt), kind: "PAYMENT", reference: e.code, detail: `${e.mode}${e.utr ? ` ${e.utr}` : ""} · ${acctName.get(String(e.account)) || ""}${e.narration ? ` · ${e.narration}` : ""}`, debit: e.amount, credit: 0, unused: e.amount - used(e), setAgainst: used(e), onAccount: !!e.onAccount, id: String(e._id) });
    else if (e.type === "DEBIT_NOTE_IN")
      rows.push({ date: e.date, at: +new Date(e.createdAt), kind: "DEBIT_NOTE_IN", reference: e.code, detail: `Supplier's debit note ${e.supplierRef} · ${e.reason}${e.narration ? ` · ${e.narration}` : ""}`, credit: e.amount, debit: 0, gst: e.gstAmount || 0, due: e.amount - (e.settled || 0), id: String(e._id) });
    else if (e.type === "DEBIT_NOTE")
      rows.push({ date: e.date, at: +new Date(e.createdAt), kind: "DEBIT_NOTE", reference: e.code, detail: `Our debit note on the supplier · ${e.reason}${e.supplierRef ? ` · their ref ${e.supplierRef}` : ""}${e.narration ? ` · ${e.narration}` : ""}`, debit: e.amount, credit: 0, gst: e.gstAmount || 0, unused: e.amount - used(e), setAgainst: used(e), onAccount: !!e.onAccount, id: String(e._id) });
    else rows.push({ date: e.date, at: +new Date(e.createdAt), kind: "CREDIT_NOTE", reference: e.code, detail: `CN ${e.supplierRef} · ${e.reason}${e.narration ? ` · ${e.narration}` : ""}`, debit: e.amount, credit: 0, gst: e.gstAmount || 0, unused: e.amount - used(e), setAgainst: used(e), onAccount: !!e.onAccount, id: String(e._id) });
  }
  for (const p of purchases as any[]) {
    rows.push({ date: istDay(p.invoiceDate), at: +new Date(p.createdAt), kind: "BILL", reference: p.purchaseCode, detail: `Invoice ${p.invoiceNumber}`, credit: p.totalAmount, debit: 0, id: String(p._id), due: p.totalAmount - paidOn(p), status: p.paymentStatus });
    // payments made straight on the bill (Accounts → Payments desk)
    for (const pay of (p.payments || []).filter((x: any) => !x.entry))
      rows.push({ date: istDay(pay.date), at: +new Date(pay.date), kind: "PAYMENT", reference: `${p.purchaseCode}`, detail: `Paid on invoice ${p.invoiceNumber} · ${pay.mode}${pay.reference ? ` ${pay.reference}` : ""}`, debit: pay.amount, credit: 0 });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
  let bal = 0;
  for (const r of rows) r.balance = bal += r.credit - r.debit;
  const opening = from ? rows.filter((r) => r.date < from).at(-1)?.balance || 0 : 0;
  const shown = rows.filter((r) => (!from || r.date >= from) && (!to || r.date <= to));
  const sum = (k: string, kinds: string[]) => rows.filter((r) => kinds.includes(r.kind)).reduce((s, r) => s + r[k], 0);
  const unusedOf = (pred: (e: any) => boolean) => (entries as any[]).filter((e) => !OWED.includes(e.type) && pred(e)).reduce((s, e) => s + Math.max(0, e.amount - used(e)), 0);
  const advance = unusedOf(() => true);
  const onAccount = unusedOf((e) => !!e.onAccount);
  return {
    supplier: { _id: sid, name: supplier.name, gstin: supplier.gstin, city: supplier.city, phone: supplier.phone },
    opening,
    rows: shown,
    // advance = everything paid / noted but not set against a bill yet (on-account part shown separately)
    totals: { billed: sum("credit", ["BILL", "OPENING"]), paid: sum("debit", ["PAYMENT"]), creditNotes: sum("debit", ["CREDIT_NOTE"]), debitNotes: sum("debit", ["DEBIT_NOTE"]), debitNotesIn: sum("credit", ["DEBIT_NOTE_IN"]), balance: bal, advance, onAccount },
    unpaid: (purchases as any[])
      .filter((p) => p.paymentStatus !== "PAID")
      .map((p) => ({ _id: p._id, purchaseCode: p.purchaseCode, invoiceNumber: p.invoiceNumber, invoiceDate: istDay(p.invoiceDate), total: p.totalAmount, due: p.totalAmount - paidOn(p) }))
      .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate)),
    openingEntry: (entries as any[]).find((e) => e.type === "OPENING") || null,
  };
}

/** Every supplier with billed, paid, credit notes and what is owed now. */
export async function supplierBalances() {
  const [suppliers, purchases, entries] = await Promise.all([
    Supplier.find().select("name city gstin isActive").sort({ name: 1 }).lean(),
    Purchase.find().select("supplier totalAmount payments").lean(),
    SupplierEntry.find({ status: "ACTIVE" }).select("supplier type amount allocations onAccount").lean(),
  ]);
  return suppliers
    .map((s: any) => {
      const mine = (purchases as any[]).filter((p) => String(p.supplier) === String(s._id));
      const es = (entries as any[]).filter((e) => String(e.supplier) === String(s._id));
      const billed = mine.reduce((t, p) => t + p.totalAmount, 0) + es.filter((e) => e.type === "OPENING").reduce((t, e) => t + e.amount, 0);
      const directPaid = mine.reduce((t, p) => t + (p.payments || []).filter((x: any) => !x.entry).reduce((u: number, x: any) => u + x.amount, 0), 0);
      const paid = directPaid + es.filter((e) => e.type === "PAYMENT").reduce((t, e) => t + e.amount, 0);
      const creditNotes = es.filter((e) => e.type === "CREDIT_NOTE").reduce((t, e) => t + e.amount, 0);
      const debitNotes = es.filter((e) => e.type === "DEBIT_NOTE").reduce((t, e) => t + e.amount, 0);
      // debit notes the supplier sent us add to what we owe
      const debitNotesIn = es.filter((e) => e.type === "DEBIT_NOTE_IN").reduce((t, e) => t + e.amount, 0);
      const advance = es.filter((e) => !OWED.includes(e.type)).reduce((t, e) => t + Math.max(0, e.amount - used(e)), 0);
      const onAccount = es.filter((e) => !OWED.includes(e.type) && e.onAccount).reduce((t, e) => t + Math.max(0, e.amount - used(e)), 0);
      return { _id: s._id, name: s.name, city: s.city, gstin: s.gstin, isActive: s.isActive, bills: mine.length, billed, paid, creditNotes, debitNotes, debitNotesIn, balance: billed + debitNotesIn - paid - creditNotes - debitNotes, advance, onAccount };
    })
    .filter((r) => r.bills || r.billed || r.paid || r.creditNotes || r.debitNotes || r.debitNotesIn || r.isActive);
}

/** Supplier payments register (newest first). */
export async function supplierPaymentRegister(q: { from?: string; to?: string; supplierId?: string }) {
  const f: any = { type: "PAYMENT" };
  if (q.supplierId && mongoose.isValidObjectId(q.supplierId)) f.supplier = oid(q.supplierId);
  if (q.from || q.to) f.date = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  const list = await SupplierEntry.find(f).populate("supplier", "name city").populate("account", "name kind").populate("allocations.purchase", "purchaseCode invoiceNumber").sort({ date: -1, createdAt: -1 }).limit(500).lean();
  const active = list.filter((e: any) => e.status === "ACTIVE");
  return {
    rows: list.map((e: any) => ({ ...e, unused: e.status === "ACTIVE" ? e.amount - used(e) : 0 })),
    total: active.reduce((s: number, e: any) => s + e.amount, 0),
    count: active.length,
  };
}

/** Credit notes received from suppliers, debit notes raised on them, or debit notes they sent us, for the register. */
export async function supplierCreditNotes(q: { from?: string; to?: string }, type: "CREDIT_NOTE" | "DEBIT_NOTE" | "DEBIT_NOTE_IN" = "CREDIT_NOTE") {
  const f: any = { type };
  if (q.from || q.to) f.date = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  const list = await SupplierEntry.find(f).populate("supplier", "name").populate("purchase", "purchaseCode invoiceNumber").sort({ date: -1, createdAt: -1 }).limit(500).lean();
  return list.map((e: any) =>
    type === "DEBIT_NOTE_IN" ? { ...e, due: e.status === "ACTIVE" ? e.amount - (e.settled || 0) : 0, unused: 0 } : { ...e, unused: e.status === "ACTIVE" ? e.amount - used(e) : 0 }
  );
}

export type { ISupplierEntry };
