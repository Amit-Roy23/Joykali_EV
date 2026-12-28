/**
 * Quotation maths (pure, unit-tested). Money in integer paise; rates before GST.
 * taxable = qty × rate − discount; GST on taxable (none on a non-GST line); IGST when the buyer's
 * state differs from ours, else CGST + SGST. Other charges (registration, insurance …) carry no GST.
 */
export interface QuoteLineInput {
  qty: number;
  rate: number;
  discount?: number;
  gstRate: number;
  nonGst?: boolean;
}

export const DEFAULT_QUOTE_TERMS = [
  "Prices are in Indian Rupees; GST is charged as shown.",
  "Registration, insurance and other charges are at actuals where shown.",
  "Delivery is subject to stock availability at the time of order.",
  "Full payment (or the financier's sanction) is needed before delivery.",
  "This quotation is not a tax invoice.",
];

export const QUOTE_VALID_DAYS = 15;

export function quoteLine(l: QuoteLineInput) {
  const qty = Number(l.qty);
  const rate = Math.round(Number(l.rate));
  const discount = Math.round(Number(l.discount || 0));
  if (!Number.isFinite(qty) || qty <= 0) throw new Error("Quantity must be more than zero");
  if (Math.round(qty * 100) !== qty * 100) throw new Error("Quantity: at most 2 decimals");
  if (!Number.isFinite(rate) || rate < 0) throw new Error("Rate cannot be negative");
  if (!Number.isFinite(discount) || discount < 0) throw new Error("Discount cannot be negative");
  const gross = Math.round(qty * rate);
  if (discount > gross) throw new Error("Discount cannot be more than the line value");
  const nonGst = !!l.nonGst;
  const gstRate = nonGst ? 0 : Number(l.gstRate || 0);
  if (![0, 0.25, 3, 5, 12, 18, 28, 40].includes(gstRate)) throw new Error("GST rate must be 0, 0.25, 3, 5, 12, 18, 28 or 40%");
  const taxable = gross - discount;
  return { qty, rate, discount, gstRate, nonGst, taxable, tax: Math.round((taxable * gstRate) / 100) };
}

export function quoteTotals(lines: QuoteLineInput[], extras: Array<{ label: string; amount: number }>, ourState: string, buyerState: string) {
  if (!lines.length) throw new Error("Add at least one line");
  const rows = lines.map(quoteLine);
  const ex = extras.map((e) => {
    const amount = Math.round(Number(e.amount));
    if (!String(e.label || "").trim()) throw new Error("Name each other charge (e.g. Registration)");
    if (!Number.isFinite(amount) || amount < 0) throw new Error("Other charges cannot be negative");
    return { label: String(e.label).trim().slice(0, 60), amount };
  }).filter((e) => e.amount > 0);
  const taxable = rows.reduce((s, r) => s + r.taxable, 0);
  const tax = rows.reduce((s, r) => s + r.tax, 0);
  const extrasTotal = ex.reduce((s, e) => s + e.amount, 0);
  const interState = !!buyerState && String(buyerState) !== String(ourState);
  // CGST/SGST split per rate, odd paisa to SGST (as on the invoice)
  const split = new Map<number, number>();
  for (const r of rows) split.set(r.gstRate, (split.get(r.gstRate) || 0) + r.tax);
  let cgst = 0;
  let sgst = 0;
  if (!interState) for (const t of split.values()) {
    cgst += Math.floor(t / 2);
    sgst += t - Math.floor(t / 2);
  }
  return { rows, extras: ex, interState, taxable, tax, cgst, sgst, igst: interState ? tax : 0, extrasTotal, total: taxable + tax + extrasTotal };
}

/** IST date + n days, as YYYY-MM-DD. */
export function addDaysYmd(ymd: string, n: number) {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

/** DRAFT / SENT past the valid-until date read as EXPIRED. */
export function effectiveQuoteStatus(q: { status: string; validUntil: string }, today: string) {
  return (q.status === "DRAFT" || q.status === "SENT") && q.validUntil < today ? "EXPIRED" : q.status;
}
