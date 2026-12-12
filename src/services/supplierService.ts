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
 * Supplier accounts (creditors): payments to suppliers, credit notes received from them and
 * opening balances, set against the supplier's bills (purchases) oldest first.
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

async function canManage(user: JWTPayload) {
  if (!(await hasPermission(user.role, "accounts.manage"))) throw new SupplierError("Only Accounts can record supplier payments and credit notes", 403);
}

async function supplierOf(id: string) {
  if (!mongoose.isValidObjectId(id)) throw new SupplierError("Choose the supplier");
  const s: any = await Supplier.findById(id).lean();
  if (!s) throw new SupplierError("Supplier not found", 404);
  return s;
}

/** Unpaid bills of a supplier, oldest first: opening balance, then purchases by invoice date. */
async function unpaidBills(supplierId: any, session?: any) {
  const [openings, purchases] = await Promise.all([
    SupplierEntry.find({ supplier: supplierId, type: "OPENING", status: "ACTIVE" }).session(session ?? null),
    Purchase.find({ supplier: supplierId, paymentStatus: { $ne: "PAID" } })
      .sort({ invoiceDate: 1, createdAt: 1 })
      .session(session ?? null),
  ]);
  return [
    ...openings.filter((o: any) => o.amount - (o.settled || 0) > 0).map((o: any) => ({ kind: "OPENING" as const, doc: o, date: o.date, due: o.amount - (o.settled || 0) })),
    ...purchases.map((p: any) => ({ kind: "PURCHASE" as const, doc: p, date: istDay(p.invoiceDate), due: p.totalAmount - paidOn(p) })).filter((b) => b.due > 0),
  ].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "OPENING" ? -1 : 1) || a.date.localeCompare(b.date));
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
    if (b.kind === "OPENING") {
      b.doc.settled = (b.doc.settled || 0) + amt;
      await b.doc.save({ session });
      entry.allocations.push({ opening: b.doc._id, amount: amt });
    } else {
      const p = b.doc;
      p.payments.push({
        amount: amt,
        date: new Date(`${entry.date}T12:00:00+05:30`),
        mode: entry.type === "CREDIT_NOTE" ? "CREDIT_NOTE" : acct?.kind === "CASH" ? "CASH" : "BANK",
        reference: entry.type === "CREDIT_NOTE" ? `${entry.code} · CN ${entry.supplierRef || ""}`.trim() : `${entry.code}${entry.utr ? ` · ${entry.utr}` : ""}`,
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

/** Use any advance / unused credit note of a supplier on its unpaid bills (after a new bill or opening). */
export async function settleSupplier(supplierId: any, session?: any) {
  const run = async (s: any) => {
    const entries = await SupplierEntry.find({ supplier: supplierId, type: { $in: ["PAYMENT", "CREDIT_NOTE"] }, status: "ACTIVE" })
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
  narration?: string;
}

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
  if (input.purchaseId) checkPurchase(await Purchase.findById(input.purchaseId).select("supplier").lean(), input.supplierId);
  const code = await generateFyCode("SUPPLIER_PAYMENT", new Date(`${date}T12:00:00+05:30`));
  const entry = await withTransaction(async (session) => {
    const [e] = await SupplierEntry.create(
      [{ code, supplier: supplier._id, type: "PAYMENT", date, amount, mode, account: a._id, utr: utr || undefined, narration: String(input.narration || "").trim() || undefined, allocations: [], createdBy: oid(user.userId), byName: user.name }],
      { session }
    );
    await allocate(e, session, input.purchaseId || null);
    return e;
  });
  const advance = entry.amount - used(entry);
  await logAudit({ user, action: "PAYMENT", resource: "SUPPLIER_PAYMENT", resourceId: String(entry._id), after: { code, supplier: supplier.name, amount, account: a.name, mode, utr, advance } });
  const { notifyRoles } = await import("./notificationService");
  await notifyRoles(["ADMIN", "BUSINESS_HEAD"], { kind: "payment", title: `Paid ${supplier.name} ${rs(amount)}`, body: `${code} from ${a.name} (${mode}${utr ? ` ${utr}` : ""}) by ${user.name}${advance > 0 ? ` · ${rs(advance)} kept as advance` : ""}.`, href: `/suppliers/${supplier._id}` }, user.userId);
  return { entry, advance };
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
  narration?: string;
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
  const amount = toPaise(input.amountRupees);
  if (!Number.isFinite(amount) || amount <= 0) throw new SupplierError("Enter the credit note amount (with GST)");
  const gst = input.gstRupees === undefined || input.gstRupees === "" ? 0 : toPaise(input.gstRupees);
  if (!Number.isFinite(gst) || gst < 0 || gst >= amount) throw new SupplierError("GST in the credit note must be less than its total");
  if (!SUPPLIER_CN_REASONS.includes(input.reason)) throw new SupplierError("Choose why the credit note was given");
  if (input.reason === "Other" && String(input.narration || "").trim().length < 3) throw new SupplierError("Write what the credit note is for");
  let purchase: any = null;
  if (input.purchaseId) {
    purchase = await Purchase.findById(input.purchaseId).select("supplier invoiceDate purchaseCode invoiceNumber").lean();
    checkPurchase(purchase, input.supplierId);
    if (date < istDay(purchase.invoiceDate)) throw new SupplierError("The credit note date is before the bill it is for");
  }
  const code = await generateFyCode("SUPPLIER_CREDIT_NOTE", new Date(`${date}T12:00:00+05:30`));
  const entry = await withTransaction(async (session) => {
    const [e] = await SupplierEntry.create(
      [{ code, supplier: supplier._id, type: "CREDIT_NOTE", date, amount, gstAmount: gst, supplierRef, reason: input.reason, purchase: purchase?._id || null, narration: String(input.narration || "").trim() || undefined, allocations: [], createdBy: oid(user.userId), byName: user.name }],
      { session }
    );
    await allocate(e, session, input.purchaseId || null);
    return e;
  });
  const unused = entry.amount - used(entry);
  await logAudit({ user, action: "CREATE", resource: "CREDIT_NOTE", resourceId: String(entry._id), after: { code, supplier: supplier.name, supplierRef, amount, gst, reason: input.reason, against: purchase?.purchaseCode, unused } });
  return { entry, unused };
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

/** Cancel a supplier payment or credit note entered by mistake (its setting against bills is undone). */
export async function cancelSupplierEntry(user: JWTPayload, id: string, reason: string) {
  await canManage(user);
  if (!mongoose.isValidObjectId(id)) throw new SupplierError("Entry not found", 404);
  if (String(reason || "").trim().length < 3) throw new SupplierError("Say why it is being cancelled");
  const out = await withTransaction(async (session) => {
    const e: any = await SupplierEntry.findById(id).session(session ?? null);
    if (!e || e.type === "OPENING") throw new SupplierError("Entry not found", 404);
    if (e.status === "CANCELLED") throw new SupplierError("Already cancelled");
    await unallocate(e, session);
    e.status = "CANCELLED";
    e.cancelReason = String(reason).trim();
    await e.save({ session });
    // money left on the account may now settle other bills
    await settleSupplier(e.supplier, session);
    return e;
  });
  await logAudit({ user, action: "CANCEL", resource: out.type === "PAYMENT" ? "SUPPLIER_PAYMENT" : "CREDIT_NOTE", resourceId: id, after: { code: out.code, amount: out.amount, reason } });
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
      rows.push({ date: e.date, at: +new Date(e.createdAt), kind: "PAYMENT", reference: e.code, detail: `${e.mode}${e.utr ? ` ${e.utr}` : ""} · ${acctName.get(String(e.account)) || ""}${e.narration ? ` · ${e.narration}` : ""}`, debit: e.amount, credit: 0, unused: e.amount - used(e), id: String(e._id) });
    else rows.push({ date: e.date, at: +new Date(e.createdAt), kind: "CREDIT_NOTE", reference: e.code, detail: `CN ${e.supplierRef} · ${e.reason}${e.narration ? ` · ${e.narration}` : ""}`, debit: e.amount, credit: 0, unused: e.amount - used(e), id: String(e._id) });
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
  const advance = (entries as any[]).filter((e) => e.type !== "OPENING").reduce((s, e) => s + Math.max(0, e.amount - used(e)), 0);
  return {
    supplier: { _id: sid, name: supplier.name, gstin: supplier.gstin, city: supplier.city, phone: supplier.phone },
    opening,
    rows: shown,
    totals: { billed: sum("credit", ["BILL", "OPENING"]), paid: sum("debit", ["PAYMENT"]), creditNotes: sum("debit", ["CREDIT_NOTE"]), balance: bal, advance },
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
    SupplierEntry.find({ status: "ACTIVE" }).select("supplier type amount allocations").lean(),
  ]);
  return suppliers
    .map((s: any) => {
      const mine = (purchases as any[]).filter((p) => String(p.supplier) === String(s._id));
      const es = (entries as any[]).filter((e) => String(e.supplier) === String(s._id));
      const billed = mine.reduce((t, p) => t + p.totalAmount, 0) + es.filter((e) => e.type === "OPENING").reduce((t, e) => t + e.amount, 0);
      const directPaid = mine.reduce((t, p) => t + (p.payments || []).filter((x: any) => !x.entry).reduce((u: number, x: any) => u + x.amount, 0), 0);
      const paid = directPaid + es.filter((e) => e.type === "PAYMENT").reduce((t, e) => t + e.amount, 0);
      const creditNotes = es.filter((e) => e.type === "CREDIT_NOTE").reduce((t, e) => t + e.amount, 0);
      const advance = es.filter((e) => e.type !== "OPENING").reduce((t, e) => t + Math.max(0, e.amount - used(e)), 0);
      return { _id: s._id, name: s.name, city: s.city, gstin: s.gstin, isActive: s.isActive, bills: mine.length, billed, paid, creditNotes, balance: billed - paid - creditNotes, advance };
    })
    .filter((r) => r.bills || r.billed || r.paid || r.creditNotes || r.isActive);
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

/** Credit notes received from suppliers (for the credit-note register). */
export async function supplierCreditNotes(q: { from?: string; to?: string }) {
  const f: any = { type: "CREDIT_NOTE" };
  if (q.from || q.to) f.date = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  const list = await SupplierEntry.find(f).populate("supplier", "name").populate("purchase", "purchaseCode invoiceNumber").sort({ date: -1, createdAt: -1 }).limit(500).lean();
  return list.map((e: any) => ({ ...e, unused: e.status === "ACTIVE" ? e.amount - used(e) : 0 }));
}

export type { ISupplierEntry };
