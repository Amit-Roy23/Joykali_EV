"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { api, Notice } from "@/components/workflow";
import { Field } from "@/components/network";
import { today } from "@/components/payments";
import { cn } from "@/components/ui/button";

const rs = (p: number) =>
  `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const BANK_MODES: Array<[string, string]> = [
  ["NEFT", "NEFT"],
  ["RTGS", "RTGS"],
  ["IMPS", "IMPS"],
  ["UPI", "UPI"],
  ["CHEQUE", "Cheque"],
];
const money = (s: string) => s.replace(/[^\d.]/g, "");

/** Suppliers for pickers (active first). */
function useSuppliers(enabled: boolean) {
  const [list, setList] = useState<any[]>([]);
  useEffect(() => {
    if (!enabled) return;
    api<any>("/api/suppliers")
      .then((d) =>
        setList(
          (Array.isArray(d) ? d : d?.suppliers || []).filter(
            (s: any) => s.isActive !== false,
          ),
        ),
      )
      .catch(() => {});
  }, [enabled]);
  return list;
}

/** A supplier's unpaid bills (to set a payment / credit note against one). */
function useUnpaid(supplierId: string) {
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    setD(null);
    if (!supplierId) return;
    api<any>(`/api/suppliers/${supplierId}/statement`)
      .then(setD)
      .catch(() => {});
  }, [supplierId]);
  return d;
}

function SupplierPick({
  value,
  onChange,
  list,
}: {
  value: string;
  onChange: (v: string) => void;
  list: any[];
}) {
  return (
    <select
      id="sp-supplier"
      className="field"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Choose supplier…</option>
      {list.map((s) => (
        <option key={s._id} value={s._id}>
          {s.name}
          {s.city ? ` · ${s.city}` : ""}
        </option>
      ))}
    </select>
  );
}

function BillPick({
  id,
  value,
  onChange,
  unpaid,
  label = "Set against",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  unpaid: any[];
  label?: string;
}) {
  return (
    <Field label={label} className="sm:col-span-2">
      <select
        id={id}
        className="field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Oldest unpaid bills first</option>
        <option value="ON_ACCOUNT">
          On account — don&apos;t set against any bill now
        </option>
        {unpaid.map((b) => (
          <option key={b._id} value={b._id}>
            {b.purchaseCode} · inv {b.invoiceNumber} · {b.invoiceDate} · due{" "}
            {rs(b.due)}
          </option>
        ))}
      </select>
      {value === "ON_ACCOUNT" && (
        <span className="mt-1 block text-xs text-slate-500">
          The money stays on the supplier&apos;s account as an advance and is
          not used on any bill until you set it against bills from the
          supplier&apos;s page.
        </span>
      )}
    </Field>
  );
}

/** Pay a supplier: from a cash / bank account; set against the oldest bills or a chosen bill; extra stays as advance. */
export function SupplierPaymentForm({
  open,
  onClose,
  onSaved,
  supplier,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  supplier?: { id: string; name: string };
}) {
  const suppliers = useSuppliers(open && !supplier);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sid = supplier?.id || v.supplierId || "";
  const st = useUnpaid(open ? sid : "");
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({
      supplierId: supplier?.id || "",
      amount: "",
      accountId: "",
      mode: "NEFT",
      utr: "",
      date: today(),
      purchaseId: "",
      narration: "",
    });
    api<any>("/api/accounts/meta")
      .then((m) =>
        setAccounts(
          (m.accounts || []).filter((a: any) => a.status !== "CLOSED"),
        ),
      )
      .catch(() => {});
  }, [open, supplier]);
  useEffect(() => {
    if (accounts.length && !accounts.some((a) => a._id === v.accountId))
      setV((x: any) => ({
        ...x,
        accountId: (
          accounts.find((a) => a.kind === "BANK" && a.isDefault) || accounts[0]
        )._id,
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts]);
  const acct = accounts.find((a) => a._id === v.accountId);
  const isCash = acct?.kind === "CASH";
  const due = st?.totals?.balance ?? null;
  const amt = Math.round(Number(v.amount || 0) * 100);
  const check = () => {
    if (!sid) return "Choose the supplier";
    if (!(amt > 0)) return "Enter the amount paid";
    if (!v.date) return "Choose the date paid";
    if (!v.accountId) return "Choose the cash / bank account it was paid from";
    if (!isCash && String(v.utr || "").length < 4)
      return v.mode === "CHEQUE"
        ? "Enter the cheque number"
        : "Enter the UTR / transaction reference";
    return null;
  };
  const save = async () => {
    const bad = check();
    setErr(bad);
    if (bad) return;
    setBusy(true);
    try {
      const r = await api<any>("/api/supplier-payments", {
        method: "POST",
        json: {
          supplierId: sid,
          amountRupees: v.amount,
          date: v.date,
          accountId: v.accountId,
          mode: isCash ? "CASH" : v.mode,
          utr: isCash ? "" : v.utr,
          purchaseId:
            v.purchaseId === "ON_ACCOUNT" ? null : v.purchaseId || null,
          onAccount: v.purchaseId === "ON_ACCOUNT",
          narration: v.narration,
        },
      });
      onSaved(
        `Payment ${r.entry.code} recorded${r.onAccount ? " — kept on account (not set against any bill)" : r.advance > 0 ? ` — ${rs(r.advance)} kept as advance with the supplier` : ""}`,
      );
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={supplier ? `Pay ${supplier.name}` : "Pay a supplier"}
      description="Set against the oldest unpaid bills first, the bill you choose, or keep it on account. Anything extra stays as an advance."
      maxWidth="xl"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {!supplier && (
          <Field label="Supplier" className="sm:col-span-2">
            <SupplierPick
              value={v.supplierId || ""}
              onChange={(x) => setV({ ...v, supplierId: x, purchaseId: "" })}
              list={suppliers}
            />
          </Field>
        )}
        {st && (
          <p className="text-xs text-slate-600 sm:col-span-2" id="sp-due">
            Owed now: <b>{rs(Math.max(0, st.totals.balance))}</b>
            {st.totals.balance < 0
              ? ` · advance with supplier ${rs(-st.totals.balance)}`
              : ""}{" "}
            · {st.unpaid.length} unpaid bill(s)
          </p>
        )}
        <Field label="Amount paid (₹)">
          <Input
            id="sp-amt"
            inputMode="decimal"
            value={v.amount || ""}
            onChange={(e) => setV({ ...v, amount: money(e.target.value) })}
          />
        </Field>
        <Field label="Date paid">
          <Input
            id="sp-date"
            type="date"
            max={today()}
            value={v.date || ""}
            onChange={(e) => setV({ ...v, date: e.target.value })}
          />
        </Field>
        <Field label="Paid from">
          <select
            id="sp-acc"
            className="field"
            value={v.accountId || ""}
            onChange={(e) => setV({ ...v, accountId: e.target.value })}
          >
            {accounts.map((a) => (
              <option key={a._id} value={a._id}>
                {a.name} ({a.kind === "CASH" ? "cash" : "bank"})
              </option>
            ))}
          </select>
        </Field>
        {!isCash ? (
          <Field label="Mode">
            <select
              id="sp-mode"
              className="field"
              value={v.mode || "NEFT"}
              onChange={(e) => setV({ ...v, mode: e.target.value })}
            >
              {BANK_MODES.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <div />
        )}
        {!isCash && (
          <Field
            label={
              v.mode === "CHEQUE" ? "Cheque number" : "UTR / transaction ref."
            }
            className="sm:col-span-2"
          >
            <Input
              id="sp-utr"
              value={v.utr || ""}
              onChange={(e) =>
                setV({
                  ...v,
                  utr: e.target.value.toUpperCase().replace(/\s/g, ""),
                })
              }
            />
          </Field>
        )}
        {sid && (
          <BillPick
            id="sp-bill"
            value={v.purchaseId || ""}
            onChange={(x) => setV({ ...v, purchaseId: x })}
            unpaid={st?.unpaid || []}
          />
        )}
        <Field label="Narration (optional)" className="sm:col-span-2">
          <Input
            id="sp-nar"
            value={v.narration || ""}
            onChange={(e) => setV({ ...v, narration: e.target.value })}
          />
        </Field>
      </div>
      {due != null &&
        amt > Math.max(0, due) &&
        amt > 0 &&
        v.purchaseId !== "ON_ACCOUNT" && (
          <Notice tone="warning" className="mt-3">
            {rs(amt - Math.max(0, due))} more than is owed — it will stay as an
            advance with the supplier.
          </Notice>
        )}
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="sp-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Record payment
        </Button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Credit / debit note amounts                                         */
/* ------------------------------------------------------------------ */

const GST_RATES = ["0", "5", "12", "18", "28"];
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Blank amount fields for a note (taxable value + GST rate; GST and total are worked out). */
export const blankAmounts = () => ({
  gstMode: "WITH",
  taxable: "",
  rate: "5",
  gst: "",
});

/** Total with GST and the GST in it, from the note's amount fields (no GST for a non-GST note). */
export function noteTotals(v: any) {
  const taxable = Number(v.taxable || 0);
  const nonGst = v.gstMode === "NONE";
  const gst = nonGst ? 0 : Number(v.gst || 0);
  return { taxable, gst, total: r2(taxable + gst), nonGst };
}

/** What is wrong with a note's amounts (null when fine). */
export function amountsError(v: any, what: string): string | null {
  const { taxable, gst, nonGst } = noteTotals(v);
  if (nonGst)
    return !v.taxable || !(taxable > 0)
      ? `Enter the amount of the ${what}`
      : null;
  if (!v.taxable || !(taxable > 0))
    return Number(v.gst) > 0
      ? `Enter the taxable value (amount before GST) of the ${what} — only GST is filled in`
      : `Enter the taxable value (amount before GST) of the ${what}`;
  if (v.gst !== "" && !(gst >= 0)) return "GST cannot be negative";
  return null;
}

/** Taxable value + GST rate → GST (editable) → total, with a live line. */
export function NoteAmountFields({
  v,
  setV,
  prefix,
  what,
}: {
  v: any;
  setV: (v: any) => void;
  prefix: string;
  what: string;
}) {
  const t = noteTotals(v);
  const withRate = (taxable: string, rate: string) =>
    rate === "custom"
      ? v.gst
      : taxable
        ? String(r2((Number(taxable) * Number(rate)) / 100))
        : "";
  const nonGst = v.gstMode === "NONE";
  return (
    <>
      <Field label="GST" className="sm:col-span-2">
        <div
          className="inline-flex rounded-xl border border-slate-200 bg-white p-1"
          role="radiogroup"
          id={`${prefix}-gstmode`}
        >
          {(
            [
              ["WITH", "With GST"],
              ["NONE", "Non-GST (no GST)"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={(v.gstMode || "WITH") === k}
              id={`${prefix}-gst-${k.toLowerCase()}`}
              onClick={() =>
                setV({
                  ...v,
                  gstMode: k,
                  ...(k === "NONE"
                    ? { gst: "" }
                    : { gst: withRate(v.taxable, v.rate) }),
                })
              }
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${(v.gstMode || "WITH") === k ? "bg-ink-900 text-white" : "text-slate-600"}`}
            >
              {l}
            </button>
          ))}
        </div>
      </Field>
      {nonGst ? (
        <Field label={`Amount of the ${what} (₹)`} className="sm:col-span-2">
          <Input
            id={`${prefix}-taxable`}
            inputMode="decimal"
            value={v.taxable || ""}
            onChange={(e) =>
              setV({ ...v, taxable: money(e.target.value), gst: "" })
            }
            placeholder="e.g. 5000"
          />
          <span className="mt-1 block text-xs text-slate-500">
            No GST is charged or reversed on this note.
          </span>
        </Field>
      ) : (
        <>
          <Field label={`Taxable value of the ${what} (₹, before GST)`}>
            <Input
              id={`${prefix}-taxable`}
              inputMode="decimal"
              value={v.taxable || ""}
              onChange={(e) => {
                const taxable = money(e.target.value);
                setV({ ...v, taxable, gst: withRate(taxable, v.rate) });
              }}
              placeholder="e.g. 100000"
            />
          </Field>
          <Field label="GST rate">
            <select
              id={`${prefix}-rate`}
              className="field"
              value={v.rate}
              onChange={(e) =>
                setV({
                  ...v,
                  rate: e.target.value,
                  gst: withRate(v.taxable, e.target.value),
                })
              }
            >
              {GST_RATES.map((r) => (
                <option key={r} value={r}>
                  {r === "0" ? "No GST (0%)" : `${r}%`}
                </option>
              ))}
              <option value="custom">Other — type the GST amount</option>
            </select>
          </Field>
          <Field label="GST amount (₹)">
            <Input
              id={`${prefix}-gst`}
              inputMode="decimal"
              value={v.gst || ""}
              onChange={(e) =>
                setV({ ...v, gst: money(e.target.value), rate: "custom" })
              }
              placeholder="worked out from the rate"
            />
          </Field>
          <Field label="Total with GST (₹)">
            <div
              id={`${prefix}-total`}
              className="field flex items-center bg-slate-50 font-semibold tabular-nums text-slate-900"
            >
              {t.total > 0 ? rs(Math.round(t.total * 100)) : "—"}
            </div>
          </Field>
        </>
      )}
    </>
  );
}

/** A note's "set against" choice: oldest bills, a chosen bill, or kept on account. */
function NoteBillPick({
  id,
  value,
  onChange,
  unpaid,
  what,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  unpaid: any[];
  what: string;
}) {
  return (
    <Field label="Set against" className="sm:col-span-2">
      <select
        id={id}
        className="field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Oldest unpaid bills first</option>
        <option value="ON_ACCOUNT">
          On account — don&apos;t set against any bill now
        </option>
        {unpaid.map((b) => (
          <option key={b._id} value={b._id}>
            {b.purchaseCode} · inv {b.invoiceNumber} · {b.invoiceDate} · due{" "}
            {rs(b.due)}
          </option>
        ))}
      </select>
      {value === "ON_ACCOUNT" && (
        <span className="mt-1 block text-xs text-slate-500">
          The {what} stays on the supplier&apos;s account as a credit. Set it
          against bills later from the supplier&apos;s page.
        </span>
      )}
    </Field>
  );
}

/**
 * A credit note received from a supplier (CREDIT: we owe less) or a debit note (DEBIT). A debit note
 * goes one of two ways, chosen first:
 *  - the supplier sent it to us (freight, rate difference, billed short): we owe MORE;
 *  - we raised it on the supplier (goods returned, short supply, billed too high): we owe LESS.
 */
function SupplierNoteForm({
  kind,
  open,
  onClose,
  onSaved,
  supplier,
  reasons,
}: {
  kind: "CREDIT" | "DEBIT";
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  supplier?: { id: string; name: string };
  reasons: string[];
}) {
  const debit = kind === "DEBIT";
  const what = debit ? "debit note" : "credit note";
  const px = debit ? "sdn" : "scn";
  const suppliers = useSuppliers(open && !supplier);
  const [v, setV] = useState<any>({});
  // debit note: "IN" = the supplier sent it to us (we owe more), "OUT" = we raised it on them (we owe less)
  const [dir, setDir] = useState<"" | "IN" | "OUT">("");
  const fromSupplier = debit && dir === "IN";
  const [reasonsIn, setReasonsIn] = useState<string[]>([]);
  useEffect(() => {
    if (open && debit && !reasonsIn.length) api<any>("/api/credit-notes?reasons=1").then((r) => setReasonsIn(r.reasons?.supplierDebitIn || [])).catch(() => {});
  }, [open, debit, reasonsIn.length]);
  const reasonList = fromSupplier ? reasonsIn : reasons;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sid = supplier?.id || v.supplierId || "";
  const st = useUnpaid(open ? sid : "");
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setDir("");
    setV({
      supplierId: supplier?.id || "",
      supplierRef: "",
      ...blankAmounts(),
      reason: reasons[0] || "",
      date: today(),
      purchaseId: "",
      narration: "",
    });
  }, [open, supplier, reasons]);
  const t = noteTotals(v);
  // the reason list follows the direction
  useEffect(() => {
    if (open && debit) setV((x: any) => ({ ...x, reason: reasonList.includes(x.reason) ? x.reason : reasonList[0] || "" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir, reasonsIn]);
  const check = () => {
    if (debit && !dir) return "Choose who made the debit note: the supplier sent it to us, or we are raising it on the supplier";
    if (!sid) return "Choose the supplier";
    if (!debit && String(v.supplierRef || "").trim().length < 2)
      return "Enter the supplier's credit note number (printed on their credit note)";
    if (fromSupplier && String(v.supplierRef || "").trim().length < 2) return "Enter the supplier's debit note number (printed on their debit note)";
    if (!v.date) return `Choose the ${what} date`;
    const a = amountsError(v, what);
    if (a) return a;
    if (!v.reason)
      return `Choose why the ${what} is ${debit ? "raised" : "given"}`;
    if (v.reason === "Other" && String(v.narration || "").trim().length < 3)
      return `Write what the ${what} is for`;
    return null;
  };
  const save = async () => {
    const bad = check();
    setErr(bad);
    if (bad) return;
    setBusy(true);
    try {
      const r = await api<any>("/api/credit-notes", {
        method: "POST",
        json: {
          side: "supplier",
          kind: fromSupplier ? "DEBIT_IN" : kind,
          supplierId: sid,
          supplierRef: v.supplierRef,
          amountRupees: t.total,
          gstRupees: t.gst,
          nonGst: t.nonGst,
          reason: v.reason,
          date: v.date,
          purchaseId: v.purchaseId || null,
          narration: v.narration,
        },
      });
      onSaved(
        fromSupplier
          ? `Supplier's debit note ${r.entry.supplierRef} entered as ${r.entry.code} — we now owe ${rs(r.entry.amount)} more${r.paidFromAdvance > 0 ? ` (${rs(r.paidFromAdvance)} of it paid from the advance already with them)` : ""}`
          : `${debit ? "Debit" : "Credit"} note ${r.entry.code} saved — we owe ${rs(r.entry.amount)} less${r.onAccount ? " (kept on account)" : r.unused > 0 ? ` · ${rs(r.unused)} will be used on the next bill` : ""}`,
      );
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const title = debit
    ? supplier
      ? `Debit note — ${supplier.name}`
      : "Supplier debit note"
    : supplier
      ? `Credit note from ${supplier.name}`
      : "Credit note received from a supplier";
  const description = debit
    ? !dir
      ? "First choose who made the debit note — it decides whether we owe the supplier more or less."
      : fromSupplier
        ? "The supplier's own debit note to us (their number) for extra charges — freight, a rate difference, short billing, interest. It is added to what we owe them and paid with the bills."
        : "Our own debit note (number given automatically) for goods returned, short supply or a rate billed too high. It is taken off what we owe the supplier."
    : "Enter the supplier's credit note. It reduces what we owe them — set against the bill it is for, the oldest bill, or kept on account.";
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={title}
      description={description}
      maxWidth="xl"
    >
      {debit && (
        <div id="sdn-dir" className="mb-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Who made the debit note">
          {(
            [
              ["IN", "The supplier sent us a debit note", "Freight, rate difference, billed short, interest — we owe them MORE"],
              ["OUT", "We are raising a debit note on the supplier", "Goods returned, short supply, billed too high — we owe them LESS"],
            ] as const
          ).map(([k, h, sub]) => (
            <button
              key={k}
              type="button"
              id={`sdn-dir-${k.toLowerCase()}`}
              role="radio"
              aria-checked={dir === k}
              onClick={() => setDir(k)}
              className={cn(
                "rounded-lg border p-3 text-left text-sm transition",
                dir === k ? (k === "IN" ? "border-amber-500 bg-amber-50 ring-1 ring-amber-500" : "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500") : "border-slate-200 hover:border-slate-300",
              )}
            >
              <span className="block font-semibold text-slate-900">{h}</span>
              <span className="mt-0.5 block text-xs text-slate-600">{sub}</span>
            </button>
          ))}
        </div>
      )}
      {(!debit || dir) && (
      <div className="grid gap-3 sm:grid-cols-2">
        {!supplier && (
          <Field label="Supplier" className="sm:col-span-2">
            <SupplierPick
              value={v.supplierId || ""}
              onChange={(x) => setV({ ...v, supplierId: x, purchaseId: "" })}
              list={suppliers}
            />
          </Field>
        )}
        <Field
          label={
            fromSupplier
              ? "Supplier's debit note no."
              : debit
                ? "Supplier's acknowledgement no. (optional)"
                : "Supplier's credit note no."
          }
        >
          <Input
            id={`${px}-ref`}
            value={v.supplierRef || ""}
            onChange={(e) =>
              setV({ ...v, supplierRef: e.target.value.toUpperCase() })
            }
          />
        </Field>
        <Field label={fromSupplier ? "Date on their debit note" : debit ? "Debit note date" : "Date on the credit note"}>
          <Input
            id={`${px}-date`}
            type="date"
            max={today()}
            value={v.date || ""}
            onChange={(e) => setV({ ...v, date: e.target.value })}
          />
        </Field>
        <NoteAmountFields v={v} setV={setV} prefix={px} what={what} />
        <Field label="Reason" className="sm:col-span-2">
          <select
            id={`${px}-reason`}
            className="field"
            value={v.reason || ""}
            onChange={(e) => setV({ ...v, reason: e.target.value })}
          >
            {reasonList.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        {sid && fromSupplier && (
          <Field label="For which bill (optional)" className="sm:col-span-2">
            <select id="sdn-bill" className="field" value={v.purchaseId || ""} onChange={(e) => setV({ ...v, purchaseId: e.target.value })}>
              <option value="">Not about one bill</option>
              {(st?.unpaid || []).map((b: any) => (
                <option key={b._id} value={b._id}>
                  {b.purchaseCode} · inv {b.invoiceNumber} · {b.invoiceDate}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-slate-500">For reference only — the amount is added to what we owe and paid with the bills, oldest first.</span>
          </Field>
        )}
        {sid && !fromSupplier && (
          <NoteBillPick
            id={`${px}-bill`}
            value={v.purchaseId || ""}
            onChange={(x) => setV({ ...v, purchaseId: x })}
            unpaid={st?.unpaid || []}
            what={what}
          />
        )}
        <Field
          label={
            v.reason === "Other" ? "What is it for?" : "Details (optional)"
          }
          className="sm:col-span-2"
        >
          <Input
            id={`${px}-nar`}
            value={v.narration || ""}
            onChange={(e) => setV({ ...v, narration: e.target.value })}
            placeholder={
              fromSupplier
                ? "e.g. freight for invoice 1234"
                : debit
                ? "e.g. 2 controllers returned from JKP-…"
                : "e.g. 2 controllers faulty in JKP-…"
            }
          />
        </Field>
      </div>
      )}
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id={`${px}-save`} disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save {what}
        </Button>
      </div>
    </Modal>
  );
}

export function SupplierCreditNoteForm(p: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  supplier?: { id: string; name: string };
  reasons: string[];
}) {
  return <SupplierNoteForm kind="CREDIT" {...p} />;
}

export function SupplierDebitNoteForm(p: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  supplier?: { id: string; name: string };
  reasons: string[];
}) {
  return <SupplierNoteForm kind="DEBIT" {...p} />;
}

type PartyRef = { type: "DEALER" | "DISTRIBUTOR"; id: string; name: string };

/** A credit note given to a dealer / distributor (they owe less) or a debit note raised on one (they owe more). */
function PartnerNoteForm({
  kind,
  open,
  onClose,
  onSaved,
  party,
  reasons,
}: {
  kind: "CREDIT" | "DEBIT";
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  party?: PartyRef;
  reasons: string[];
}) {
  const debit = kind === "DEBIT";
  const what = debit ? "debit note" : "credit note";
  const px = debit ? "pdn" : "pcn";
  const [parties, setParties] = useState<
    Array<{ type: string; id: string; name: string; supplied?: boolean }>
  >([]);
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({
      party: party ? `${party.type}:${party.id}` : "",
      ...blankAmounts(),
      reason: reasons[0] || "",
      date: today(),
      against: "",
      narration: "",
    });
    if (!party)
      api<any>("/api/payments/parties")
        .then((d) => setParties(Array.isArray(d) ? d : d?.parties || []))
        .catch(() => {});
  }, [open, party, reasons]);
  const t = noteTotals(v);
  const check = () => {
    if (!v.party) return "Choose the dealer or distributor";
    if (!v.date) return `Choose the ${what} date`;
    const a = amountsError(v, what);
    if (a) return a;
    if (!v.reason)
      return `Choose why the ${what} is ${debit ? "raised" : "given"}`;
    if (v.reason === "Other" && String(v.narration || "").trim().length < 3)
      return `Write what the ${what} is for`;
    return null;
  };
  const save = async () => {
    const bad = check();
    setErr(bad);
    if (bad) return;
    setBusy(true);
    try {
      const [type, id] = String(v.party).split(":");
      const r = await api<any>("/api/credit-notes", {
        method: "POST",
        json: {
          side: "partner",
          kind,
          partyType: type,
          partyId: id,
          amountRupees: t.total,
          gstRupees: t.gst,
          nonGst: t.nonGst,
          reason: v.reason,
          date: v.date,
          against: v.against,
          narration: v.narration,
        },
      });
      onSaved(
        `${debit ? "Debit" : "Credit"} note ${r.reference} ${debit ? "raised" : "given"} — ${rs(Math.round(t.total * 100))}`,
      );
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const title = debit
    ? party
      ? `Debit note on ${party.name}`
      : "Raise a debit note"
    : party
      ? `Credit note to ${party.name}`
      : "Give a credit note";
  const description = debit
    ? "For a rate difference, short billing, interest on late payment, freight or cheque bounce. The amount is added to what the partner owes and they are told."
    : "For a defect, rate difference, scheme or goods returned. The partner's account is credited at once and they are told.";
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={title}
      description={description}
      maxWidth="xl"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {!party && (
          <Field label={debit ? "On" : "To"} className="sm:col-span-2">
            <select
              id={`${px}-party`}
              className="field"
              value={v.party || ""}
              onChange={(e) => setV({ ...v, party: e.target.value })}
            >
              <option value="">Choose dealer / distributor…</option>
              {parties.map((p) => (
                <option key={`${p.type}:${p.id}`} value={`${p.type}:${p.id}`}>
                  {p.name} ({p.type === "DEALER" ? "dealer" : "distributor"})
                </option>
              ))}
            </select>
          </Field>
        )}
        <NoteAmountFields v={v} setV={setV} prefix={px} what={what} />
        <Field label="Reason">
          <select
            id={`${px}-reason`}
            className="field"
            value={v.reason || ""}
            onChange={(e) => setV({ ...v, reason: e.target.value })}
          >
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        <Field label="Date">
          <Input
            id={`${px}-date`}
            type="date"
            max={today()}
            value={v.date || ""}
            onChange={(e) => setV({ ...v, date: e.target.value })}
          />
        </Field>
        <Field label="Against invoice (optional)" className="sm:col-span-2">
          <Input
            id={`${px}-against`}
            value={v.against || ""}
            onChange={(e) =>
              setV({ ...v, against: e.target.value.toUpperCase() })
            }
            placeholder="e.g. JKI/2026-27/0012"
          />
        </Field>
        <Field
          label={
            v.reason === "Other" ? "What is it for?" : "Details (optional)"
          }
          className="sm:col-span-2"
        >
          <Input
            id={`${px}-nar`}
            value={v.narration || ""}
            onChange={(e) => setV({ ...v, narration: e.target.value })}
          />
        </Field>
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id={`${px}-save`} disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}{" "}
          {debit ? "Raise debit note" : "Give credit note"}
        </Button>
      </div>
    </Modal>
  );
}

export function PartnerCreditNoteForm(p: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  party?: PartyRef;
  reasons: string[];
}) {
  return <PartnerNoteForm kind="CREDIT" {...p} />;
}

export function PartnerDebitNoteForm(p: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  party?: PartyRef;
  reasons: string[];
}) {
  return <PartnerNoteForm kind="DEBIT" {...p} />;
}

/** Set a supplier payment / credit / debit note against bills, or keep it on account. */
export function EntryUseForm({
  open,
  onClose,
  onSaved,
  entry,
  supplierId,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  entry: any;
  supplierId: string;
}) {
  const st = useUnpaid(open ? supplierId : "");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setTo(entry?.onAccount ? "" : "ON_ACCOUNT");
  }, [open, entry]);
  if (!entry) return null;
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>(`/api/supplier-entries/${entry.id}`, {
        method: "PATCH",
        json:
          to === "ON_ACCOUNT"
            ? { to: "ON_ACCOUNT" }
            : { to: "BILLS", purchaseId: to || null },
      });
      onSaved(
        to === "ON_ACCOUNT"
          ? `${entry.reference} kept on account`
          : r.setAgainst > 0
            ? `${entry.reference}: ${rs(r.setAgainst)} set against bills${r.unused > 0 ? ` · ${rs(r.unused)} still unused` : ""}`
            : `${entry.reference}: no unpaid bill to set it against — it stays as an advance`,
      );
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={`Set against bills — ${entry.reference}`}
      description={`${rs(entry.debit)} · ${entry.onAccount ? "now kept on account" : `${rs(entry.setAgainst || 0)} set against bills, ${rs(entry.unused || 0)} unused`}`}
    >
      <Field label="Use it for">
        <select
          id="use-to"
          className="field"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        >
          <option value="">Oldest unpaid bills first</option>
          <option value="ON_ACCOUNT">
            Keep on account (take it off its bills)
          </option>
          {(st?.unpaid || []).map((b: any) => (
            <option key={b._id} value={b._id}>
              {b.purchaseCode} · inv {b.invoiceNumber} · {b.invoiceDate} · due{" "}
              {rs(b.due)}
            </option>
          ))}
        </select>
      </Field>
      {st && st.unpaid.length === 0 && to !== "ON_ACCOUNT" && (
        <Notice tone="info" className="mt-3">
          No unpaid bills right now — it will be used on the next bill.
        </Notice>
      )}
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="use-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </Button>
      </div>
    </Modal>
  );
}

/** What was owed to a supplier before the software. */
export function SupplierOpeningForm({
  open,
  onClose,
  onSaved,
  supplier,
  current,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  supplier: { id: string; name: string };
  current?: any;
}) {
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({
      amount: current ? String(current.amount / 100) : "",
      date: current?.date || today(),
      note: current?.narration || "",
    });
  }, [open, current]);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/suppliers/${supplier.id}/opening`, {
        method: "PUT",
        json: { amountRupees: v.amount || 0, date: v.date, note: v.note },
      });
      onSaved("Opening balance saved");
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={`Opening balance — ${supplier.name}`}
      description="What was owed to this supplier on the day you started using the software (bills not entered here). Enter 0 to remove it."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Amount owed (₹)">
          <Input
            id="sob-amt"
            inputMode="decimal"
            value={v.amount || ""}
            onChange={(e) => setV({ ...v, amount: money(e.target.value) })}
          />
        </Field>
        <Field label="As on">
          <Input
            id="sob-date"
            type="date"
            max={today()}
            value={v.date || ""}
            onChange={(e) => setV({ ...v, date: e.target.value })}
          />
        </Field>
        <Field label="Note (optional)" className="sm:col-span-2">
          <Input
            id="sob-note"
            value={v.note || ""}
            onChange={(e) => setV({ ...v, note: e.target.value })}
            placeholder="e.g. as per supplier statement 31 Mar"
          />
        </Field>
      </div>
      {current?.settled > 0 && (
        <Notice tone="info" className="mt-3">
          {rs(current.settled)} of it is already paid.
        </Notice>
      )}
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="sob-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </Button>
      </div>
    </Modal>
  );
}

/** Ask for a reason, then cancel (payment / credit note). */
export function CancelEntry({
  open,
  title,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setReason("");
      setErr(null);
    }
  }, [open]);
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={title}
      description="Only for an entry made by mistake. It stays in the history as cancelled."
    >
      <Field label="Why is it being cancelled?">
        <Input
          id="cancel-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Keep it
        </Button>
        <Button
          id="cancel-confirm"
          variant="destructive"
          disabled={busy || reason.trim().length < 3}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await onConfirm(reason.trim());
              onClose();
            } catch (e: any) {
              setErr(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Cancel entry
        </Button>
      </div>
    </Modal>
  );
}
