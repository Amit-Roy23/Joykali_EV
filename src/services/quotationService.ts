import mongoose from "mongoose";
import { JWTPayload } from "@/types";
import { Quotation, QuotationPartyKind } from "@/models/Quotation";
import { VehicleModel } from "@/models/VehicleModel";
import { Item } from "@/models/Item";
import { Dealer } from "@/models/Dealer";
import { Distributor } from "@/models/Distributor";
import { User } from "@/models/User";
import { generateFyCode } from "@/lib/codeGenerator";
import { getScopeFilter, hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { addDaysYmd, DEFAULT_QUOTE_TERMS, effectiveQuoteStatus, QUOTE_VALID_DAYS, quoteTotals } from "@/lib/quotation";
import { loadCompany } from "./invoicePdf";

export class QuoteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const same = (a: any, b: any) => !!a && !!b && String(a) === String(b);
const todayIst = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const paise = (r: any) => Math.round(Number(r || 0) * 100);

export async function canQuote(user: JWTPayload) {
  return (await hasPermission(user.role, "sales.create")) || (await hasPermission(user.role, "parts.sell"));
}
async function assertCanQuote(user: JWTPayload) {
  if (!(await canQuote(user))) throw new QuoteError("You cannot make quotations", 403);
}

/** Who sees which quotes: the same reach as sales (own / team / all; an outlet sees its outlet's). */
async function scope(user: JWTPayload): Promise<Record<string, any>> {
  const f: any = await getScopeFilter(user, "sales");
  if (f.soldBy) return { createdBy: f.soldBy };
  return f;
}

async function loadVisible(user: JWTPayload, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new QuoteError("Quotation not found", 404);
  const q = await Quotation.findOne({ _id: oid(id), ...(await scope(user)) });
  if (!q) throw new QuoteError("Quotation not found", 404);
  return q;
}

/** The person who made it, or anyone who sees all sales, may change a quote. */
async function assertCanChange(user: JWTPayload, q: any) {
  if (same(q.createdBy, user.userId)) return;
  if (await hasPermission(user.role, "sales.view.all")) return;
  throw new QuoteError("Only the person who made this quotation (or a manager) can change it", 403);
}

/** Masters for the quotation form: models, items and — for people who can see them — dealers / distributors. */
export async function quotationOptions(user: JWTPayload) {
  await assertCanQuote(user);
  const [models, items, company, canDealers, canDistributors] = await Promise.all([
    VehicleModel.find({ isActive: true }).select("name variant category sellingPrice dealerPrice distributorPrice gstRate hsnCode batteryType rangeKm").sort({ name: 1 }).lean(),
    Item.find({ isActive: true }).select("code name category unit hsnCode gstRate nonGst sellingPrice dealerPrice").sort({ name: 1 }).lean(),
    loadCompany(),
    hasPermission(user.role, "dealer.view"),
    hasPermission(user.role, "distributor.view"),
  ]);
  const [dealers, distributors] = await Promise.all([
    canDealers ? Dealer.find({ status: "ACTIVE" }).select("name dealerCode ownerName phone email address city gstin stateCode pincode").sort({ name: 1 }).lean() : [],
    canDistributors ? Distributor.find({ status: "ACTIVE" }).select("name distributorCode ownerName phone email address city gstin stateCode pincode").sort({ name: 1 }).lean() : [],
  ]);
  return { models, items, dealers, distributors, stateCode: company.stateCode, terms: DEFAULT_QUOTE_TERMS, validDays: QUOTE_VALID_DAYS, today: todayIst() };
}

interface QuoteInput {
  date?: string;
  validUntil?: string;
  priceList?: string;
  party: { kind: QuotationPartyKind; refId?: string | null; name?: string; contactPerson?: string; phone?: string; email?: string; address?: string; gstin?: string; stateCode?: string };
  lines: Array<{ kind: "MODEL" | "ITEM" | "CUSTOM"; modelId?: string; itemId?: string; description?: string; spec?: string; hsn?: string; unit?: string; qty: number; rateRupees: number; discountRupees?: number; gstRate?: number; nonGst?: boolean }>;
  extras?: Array<{ label: string; amountRupees: number }>;
  subject?: string;
  notes?: string;
  terms?: string[] | string;
}

/** Check and price everything the form sent; masters fill HSN / GST so a line cannot carry the wrong tax. */
async function build(input: QuoteInput) {
  const company = await loadCompany();
  const date = input.date && YMD.test(input.date) ? input.date : todayIst();
  const validUntil = input.validUntil && YMD.test(input.validUntil) ? input.validUntil : addDaysYmd(date, QUOTE_VALID_DAYS);
  if (validUntil < date) throw new QuoteError("“Valid until” is before the quotation date");
  if (validUntil > addDaysYmd(date, 180)) throw new QuoteError("A quotation can be valid for at most 180 days");
  const priceList = ["DEALER", "DISTRIBUTOR"].includes(String(input.priceList)) ? (input.priceList as "DEALER" | "DISTRIBUTOR") : "RETAIL";

  // party
  const p = input.party || ({} as QuoteInput["party"]);
  if (!["CUSTOMER", "DEALER", "DISTRIBUTOR", "BUSINESS"].includes(p.kind)) throw new QuoteError("Choose who the quotation is for");
  const party: any = { kind: p.kind, ref: null, name: String(p.name || "").trim(), contactPerson: String(p.contactPerson || "").trim(), phone: String(p.phone || "").replace(/\D/g, ""), email: String(p.email || "").trim(), address: String(p.address || "").trim(), gstin: String(p.gstin || "").toUpperCase().trim(), stateCode: String(p.stateCode || "") };
  // a dealer / distributor quote can go to someone not yet in the system (a prospect): typed in,
  // and later moved onto the dealer record with "Move to dealer"
  if ((p.kind === "DEALER" || p.kind === "DISTRIBUTOR") && p.refId) {
    if (!mongoose.isValidObjectId(p.refId)) throw new QuoteError(`Choose the ${p.kind.toLowerCase()}`);
    const d: any = p.kind === "DEALER" ? await Dealer.findById(p.refId).lean() : await Distributor.findById(p.refId).lean();
    if (!d) throw new QuoteError(`${p.kind === "DEALER" ? "Dealer" : "Distributor"} not found`, 404);
    Object.assign(party, { ref: d._id, name: d.name, contactPerson: party.contactPerson || d.ownerName || "", phone: party.phone || d.phone || "", email: party.email || d.email || "", address: party.address || [d.address, d.city, d.pincode].filter(Boolean).join(", "), gstin: d.gstin || "", stateCode: d.stateCode || (d.gstin ? String(d.gstin).slice(0, 2) : "") });
  }
  if (party.name.length < 2) throw new QuoteError("Enter the name the quotation is addressed to");
  if (party.phone && !/^\d{10}$/.test(party.phone)) throw new QuoteError("Phone must be 10 digits");
  if (p.kind === "CUSTOMER" && !party.phone) throw new QuoteError("Enter the customer's 10-digit phone");
  if ((p.kind === "DEALER" || p.kind === "DISTRIBUTOR") && !party.ref && !party.phone) throw new QuoteError(`Enter the new ${p.kind.toLowerCase()}'s 10-digit phone`);
  if (party.email && !/^\S+@\S+\.\S+$/.test(party.email)) throw new QuoteError("Email does not look right");
  if (party.gstin) {
    if (!GSTIN.test(party.gstin)) throw new QuoteError("GSTIN does not look right (15 characters, e.g. 19ABCDE1234F1Z5)");
    party.stateCode = party.gstin.slice(0, 2);
  }
  if (!/^\d{2}$/.test(party.stateCode)) party.stateCode = company.stateCode;

  // lines
  if (!Array.isArray(input.lines) || !input.lines.length) throw new QuoteError("Add at least one line");
  if (input.lines.length > 15) throw new QuoteError("At most 15 lines on one quotation");
  const modelIds = input.lines.filter((l) => l.kind === "MODEL").map((l) => l.modelId).filter((x) => x && mongoose.isValidObjectId(x));
  const itemIds = input.lines.filter((l) => l.kind === "ITEM").map((l) => l.itemId).filter((x) => x && mongoose.isValidObjectId(x));
  const [models, items] = await Promise.all([VehicleModel.find({ _id: { $in: modelIds } }).lean(), Item.find({ _id: { $in: itemIds } }).lean()]);
  const lines = input.lines.map((l, i) => {
    const n = `Line ${i + 1}`;
    if (l.kind === "MODEL") {
      const m: any = models.find((x: any) => same(x._id, l.modelId));
      if (!m) throw new QuoteError(`${n}: choose the vehicle model`);
      return { kind: "MODEL", model: m._id, item: null, description: `${m.name}${m.variant ? ` ${m.variant}` : ""}`, spec: String(l.spec ?? [m.batteryType, m.rangeKm ? `${m.rangeKm} km range` : ""].filter(Boolean).join(" · ")).slice(0, 120), hsn: m.hsnCode || "", unit: "NOS", qty: l.qty, rate: paise(l.rateRupees), discount: paise(l.discountRupees), gstRate: m.gstRate ?? 5, nonGst: false };
    }
    if (l.kind === "ITEM") {
      const it: any = items.find((x: any) => same(x._id, l.itemId));
      if (!it) throw new QuoteError(`${n}: choose the part / accessory`);
      return { kind: "ITEM", model: null, item: it._id, description: it.name, spec: String(l.spec ?? (it.code || "")).slice(0, 120), hsn: it.hsnCode || "", unit: it.unit || "PCS", qty: l.qty, rate: paise(l.rateRupees), discount: paise(l.discountRupees), gstRate: it.nonGst ? 0 : it.gstRate ?? 18, nonGst: !!it.nonGst };
    }
    if (l.kind !== "CUSTOM") throw new QuoteError(`${n}: unknown line`);
    const description = String(l.description || "").trim().slice(0, 120);
    if (description.length < 2) throw new QuoteError(`${n}: describe what is being quoted`);
    return { kind: "CUSTOM", model: null, item: null, description, spec: String(l.spec || "").slice(0, 120), hsn: String(l.hsn || "").trim().slice(0, 8), unit: String(l.unit || "NOS").toUpperCase().slice(0, 6), qty: l.qty, rate: paise(l.rateRupees), discount: paise(l.discountRupees), gstRate: l.nonGst ? 0 : Number(l.gstRate ?? 18), nonGst: !!l.nonGst };
  });
  let t;
  try {
    t = quoteTotals(lines, (input.extras || []).map((e) => ({ label: e.label, amount: paise(e.amountRupees) })), company.stateCode, party.stateCode);
  } catch (e: any) {
    throw new QuoteError(e.message);
  }
  const priced = lines.map((l, i) => ({ ...l, ...t.rows[i] }));
  if (priced.some((l) => l.rate <= 0)) throw new QuoteError("Every line needs a rate");
  const termsIn = Array.isArray(input.terms) ? input.terms : String(input.terms ?? "").split("\n");
  const terms = termsIn.map((x) => String(x).trim()).filter(Boolean).slice(0, 12).map((x) => x.slice(0, 200));
  return {
    date,
    validUntil,
    priceList,
    party,
    lines: priced,
    extras: t.extras,
    interState: t.interState,
    taxable: t.taxable,
    tax: t.tax,
    extrasTotal: t.extrasTotal,
    total: t.total,
    subject: String(input.subject || "").trim().slice(0, 150),
    notes: String(input.notes || "").trim().slice(0, 1000),
    terms: input.terms === undefined ? DEFAULT_QUOTE_TERMS : terms,
  };
}

const view = (q: any) => {
  const o = typeof q.toObject === "function" ? q.toObject() : q;
  return { ...o, status: effectiveQuoteStatus(o, todayIst()), storedStatus: o.status };
};

export async function createQuotation(user: JWTPayload, input: QuoteInput) {
  await assertCanQuote(user);
  const data = await build(input);
  const me: any = await User.findById(user.userId).select("outlet").lean();
  const code = await generateFyCode("QUOTATION", new Date(`${data.date}T12:00:00+05:30`));
  const q = await Quotation.create({ ...data, code, status: "DRAFT", outlet: me?.outlet || null, createdBy: oid(user.userId), byName: user.name, history: [{ status: "DRAFT", at: new Date(), by: oid(user.userId), byName: user.name }] });
  await logAudit({ user, action: "CREATE", resource: "QUOTATION", resourceId: String(q._id), after: { code, party: data.party.name, total: data.total } });
  return view(q);
}

export async function updateQuotation(user: JWTPayload, id: string, input: QuoteInput) {
  const q = await loadVisible(user, id);
  await assertCanChange(user, q);
  if (q.status !== "DRAFT") throw new QuoteError("Only a draft can be edited. A sent quotation is changed with “Revise”, which keeps the one the customer has.", 409);
  const data = await build(input);
  q.set(data);
  q.history.push({ status: "EDITED", at: new Date(), by: oid(user.userId), byName: user.name });
  await q.save();
  await logAudit({ user, action: "UPDATE", resource: "QUOTATION", resourceId: String(q._id), after: { code: q.code, total: data.total } });
  return view(q);
}

export async function getQuotation(user: JWTPayload, id: string) {
  const q: any = await loadVisible(user, id);
  const out: any = view(q);
  out.canChange = same(q.createdBy, user.userId) || (await hasPermission(user.role, "sales.view.all"));
  out.canSell = await hasPermission(user.role, "sales.create");
  return out;
}

export async function listQuotations(user: JWTPayload, opts: { status?: string; q?: string; partyRef?: string } = {}) {
  const f: any = { ...(await scope(user)) };
  if (opts.partyRef && mongoose.isValidObjectId(opts.partyRef)) f["party.ref"] = oid(opts.partyRef);
  const today = todayIst();
  if (opts.status === "EXPIRED") Object.assign(f, { status: { $in: ["DRAFT", "SENT"] }, validUntil: { $lt: today } });
  // open = still to be won: draft / sent and valid, or accepted and not yet made into a sale
  else if (opts.status === "OPEN") f.$and = [{ $or: [{ status: "ACCEPTED" }, { status: { $in: ["DRAFT", "SENT"] }, validUntil: { $gte: today } }] }];
  else if (opts.status && opts.status !== "ALL") f.status = opts.status;
  if (opts.q?.trim()) {
    const rx = new RegExp(opts.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    f.$or = [{ code: rx }, { "party.name": rx }, { "party.phone": rx }];
  }
  const rows = await Quotation.find(f).select("code revision date validUntil party.name party.kind party.ref party.phone total status byName lines.description convertedRef createdAt").sort({ createdAt: -1 }).limit(300).lean();
  return rows.map(view);
}

type Action = "SEND" | "ACCEPT" | "REJECT" | "CANCEL" | "CONVERT" | "REOPEN";
const MOVES: Record<Action, { from: string[]; to: string; needNote?: boolean }> = {
  SEND: { from: ["DRAFT"], to: "SENT" },
  ACCEPT: { from: ["DRAFT", "SENT"], to: "ACCEPTED" },
  REJECT: { from: ["DRAFT", "SENT", "ACCEPTED"], to: "REJECTED", needNote: true },
  CANCEL: { from: ["DRAFT", "SENT", "ACCEPTED"], to: "CANCELLED", needNote: true },
  CONVERT: { from: ["SENT", "ACCEPTED"], to: "CONVERTED" },
  REOPEN: { from: ["REJECTED"], to: "SENT" },
};

/** Status changes: sent, accepted, rejected (why), cancelled (why), converted (with the sale / order number). */
export async function setQuotationStatus(user: JWTPayload, id: string, input: { action: Action; note?: string; ref?: string }) {
  const q = await loadVisible(user, id);
  await assertCanChange(user, q);
  const mv = MOVES[input.action];
  if (!mv) throw new QuoteError("Unknown action");
  const now = effectiveQuoteStatus(q, todayIst());
  if (!mv.from.includes(q.status)) throw new QuoteError(`A ${now.toLowerCase()} quotation cannot be marked ${mv.to.toLowerCase()}`, 409);
  if (now === "EXPIRED" && ["SEND", "ACCEPT"].includes(input.action)) throw new QuoteError("This quotation has expired — use “Copy as new” to quote again with today's prices", 409);
  const note = String(input.note || "").trim().slice(0, 300);
  if (mv.needNote && note.length < 3) throw new QuoteError("Say why (a few words)");
  if (input.action === "CONVERT") {
    const ref = String(input.ref || "").trim().slice(0, 60);
    if (ref.length < 3) throw new QuoteError("Enter the sale invoice / order number this quotation became");
    q.convertedRef = ref;
  }
  q.status = mv.to as any;
  q.statusNote = note;
  q.history.push({ status: mv.to, at: new Date(), by: oid(user.userId), byName: user.name, note: note || input.ref || "" });
  await q.save();
  await logAudit({ user, action: "UPDATE", resource: "QUOTATION", resourceId: String(q._id), after: { code: q.code, status: mv.to, note } });
  return view(q);
}

/**
 * Move a quotation onto a dealer / distributor record — e.g. it was made for a prospect (or a
 * customer / business) who has now become, or belongs with, that dealer. The party takes the
 * dealer's name, GSTIN and state, so CGST+SGST / IGST is worked out again; the rates stay as quoted
 * unless `reprice` (draft only) puts the dealer / distributor list prices on the vehicle and item
 * lines. Who it was for before is kept in `movedFrom` and the history.
 */
export async function moveQuotation(user: JWTPayload, id: string, input: { kind?: string; refId?: string; reprice?: boolean }) {
  const q: any = await loadVisible(user, id);
  await assertCanChange(user, q);
  const kind = input.kind === "DISTRIBUTOR" ? "DISTRIBUTOR" : "DEALER";
  if (!(await hasPermission(user.role, kind === "DEALER" ? "dealer.view" : "distributor.view"))) throw new QuoteError(`You cannot see the ${kind.toLowerCase()} list`, 403);
  if (["CONVERTED", "CANCELLED"].includes(q.status)) throw new QuoteError(`A ${q.status.toLowerCase()} quotation cannot be moved — use “Copy as new”`, 409);
  if (!input.refId || !mongoose.isValidObjectId(input.refId)) throw new QuoteError(`Choose the ${kind.toLowerCase()}`);
  const d: any = kind === "DEALER" ? await Dealer.findById(input.refId).lean() : await Distributor.findById(input.refId).lean();
  if (!d) throw new QuoteError(`${kind === "DEALER" ? "Dealer" : "Distributor"} not found`, 404);
  if (q.party.kind === kind && same(q.party.ref, d._id)) throw new QuoteError(`This quotation is already for ${d.name}`, 409);
  if (input.reprice && q.status !== "DRAFT") throw new QuoteError("Prices can be changed on a draft only — move it as quoted, then use “Revise” for new prices", 409);
  const company = await loadCompany();
  const before = q.party.toObject ? q.party.toObject() : { ...q.party };
  const party = {
    kind,
    ref: d._id,
    name: d.name,
    contactPerson: d.ownerName || before.contactPerson || "",
    phone: d.phone || before.phone || "",
    email: d.email || before.email || "",
    address: [d.address, d.city, d.pincode].filter(Boolean).join(", ") || before.address || "",
    gstin: d.gstin || "",
    stateCode: d.stateCode || (d.gstin ? String(d.gstin).slice(0, 2) : "") || before.stateCode || company.stateCode,
  };
  let lines = q.lines.map((l: any) => (l.toObject ? l.toObject() : { ...l }));
  if (input.reprice) {
    const mIds = lines.filter((l: any) => l.kind === "MODEL" && l.model).map((l: any) => l.model);
    const iIds = lines.filter((l: any) => l.kind === "ITEM" && l.item).map((l: any) => l.item);
    const [models, items] = await Promise.all([VehicleModel.find({ _id: { $in: mIds } }).lean(), Item.find({ _id: { $in: iIds } }).lean()]);
    const list = (m: any) => (kind === "DISTRIBUTOR" ? m.distributorPrice || m.dealerPrice || m.sellingPrice : m.dealerPrice || m.sellingPrice) || 0;
    lines = lines.map((l: any) => {
      const m: any = l.kind === "MODEL" ? models.find((x: any) => same(x._id, l.model)) : l.kind === "ITEM" ? items.find((x: any) => same(x._id, l.item)) : null;
      return m && list(m) > 0 ? { ...l, rate: list(m), discount: 0 } : l;
    });
    q.priceList = kind;
  }
  let t;
  try {
    t = quoteTotals(lines, (q.extras || []).map((e: any) => ({ label: e.label, amount: e.amount })), company.stateCode, party.stateCode);
  } catch (e: any) {
    throw new QuoteError(e.message);
  }
  q.party = party;
  q.lines = lines.map((l: any, i: number) => ({ ...l, ...t.rows[i] }));
  Object.assign(q, { extras: t.extras, interState: t.interState, taxable: t.taxable, tax: t.tax, extrasTotal: t.extrasTotal, total: t.total });
  q.movedFrom = [...(q.movedFrom || []), { kind: before.kind, ref: before.ref || null, name: before.name, phone: before.phone || "", at: new Date(), byName: user.name }];
  const note = `Moved to ${kind === "DEALER" ? "dealer" : "distributor"} ${d.name}${d.dealerCode || d.code ? ` (${d.dealerCode || d.code})` : ""} — was for ${before.name}${input.reprice ? "; repriced at the " + kind.toLowerCase() + " price list" : ""}`;
  q.history.push({ status: "MOVED", at: new Date(), by: oid(user.userId), byName: user.name, note });
  await q.save();
  await logAudit({ user, action: "UPDATE", resource: "QUOTATION", resourceId: String(q._id), before: { party: before.name, kind: before.kind }, after: { code: q.code, party: d.name, kind, total: t.total } });
  return view(q);
}

/**
 * New quotation from an old one. REVISE (a sent / accepted quote that is still valid): the copy keeps
 * the number with -R1, -R2 …, and the old one is cancelled as "revised". COPY: a fresh number and
 * today's date, the old one untouched (for an expired or closed quote).
 */
export async function copyQuotation(user: JWTPayload, id: string, mode: "REVISE" | "COPY") {
  await assertCanQuote(user);
  const src: any = await loadVisible(user, id);
  const today = todayIst();
  const base = src.toObject();
  const fresh: any = {
    priceList: base.priceList,
    party: base.party,
    lines: base.lines,
    extras: base.extras,
    interState: base.interState,
    taxable: base.taxable,
    tax: base.tax,
    extrasTotal: base.extrasTotal,
    total: base.total,
    subject: base.subject,
    notes: base.notes,
    terms: base.terms,
    date: today,
    validUntil: addDaysYmd(today, QUOTE_VALID_DAYS),
    status: "DRAFT",
    createdBy: oid(user.userId),
    byName: user.name,
    outlet: base.outlet || null,
  };
  let code: string;
  if (mode === "REVISE") {
    await assertCanChange(user, src);
    if (!["SENT", "ACCEPTED"].includes(src.status)) throw new QuoteError("Only a sent or accepted quotation is revised; edit a draft directly", 409);
    const root = String(src.code).replace(/-R\d+$/, "");
    const revision = (await Quotation.countDocuments({ code: new RegExp(`^${root.replace(/[/]/g, "\\/")}(-R\\d+)?$`) })) || 1;
    code = `${root}-R${revision}`;
    fresh.revision = revision;
    fresh.revisedFrom = src._id;
  } else {
    code = await generateFyCode("QUOTATION");
    fresh.revisedFrom = src._id;
  }
  // prices are kept as quoted; the form shows today's list price next to each line
  const q = await Quotation.create({ ...fresh, code, history: [{ status: "DRAFT", at: new Date(), by: oid(user.userId), byName: user.name, note: `${mode === "REVISE" ? "Revision of" : "Copied from"} ${src.code}` }] });
  if (mode === "REVISE") {
    src.status = "CANCELLED";
    src.statusNote = `Revised as ${code}`;
    src.history.push({ status: "CANCELLED", at: new Date(), by: oid(user.userId), byName: user.name, note: `Revised as ${code}` });
    await src.save();
  }
  await logAudit({ user, action: "CREATE", resource: "QUOTATION", resourceId: String(q._id), after: { code, from: src.code, mode } });
  return view(q);
}

/** A sale was recorded from this quotation: link it (never fails the sale). */
export async function markQuotationSold(user: JWTPayload, id: string, sale: { _id: any; saleCode: string }) {
  if (!id || !mongoose.isValidObjectId(id)) return;
  const q = await Quotation.findById(id);
  if (!q || ["CONVERTED", "CANCELLED"].includes(q.status)) return;
  q.status = "CONVERTED";
  q.convertedRef = sale.saleCode;
  q.convertedSale = sale._id;
  q.history.push({ status: "CONVERTED", at: new Date(), by: oid(user.userId), byName: user.name, note: `Sale ${sale.saleCode}` });
  await q.save();
}
