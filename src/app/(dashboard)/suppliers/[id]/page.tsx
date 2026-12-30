"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FileMinus, Landmark, Plus, ReceiptText } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Skeleton, StatCard } from "@/components/ui/kit";
import { useSession } from "@/components/layout/session";
import { api, dt, Notice, rupees, rupeesShort } from "@/components/workflow";
import { CancelEntry, EntryUseForm, SupplierCreditNoteForm, SupplierDebitNoteForm, SupplierOpeningForm, SupplierPaymentForm } from "@/components/supplierAccounts";

const KIND: Record<string, string> = { OPENING: "Opening balance", BILL: "Bill", PAYMENT: "Payment", CREDIT_NOTE: "Credit note", DEBIT_NOTE: "Our debit note", DEBIT_NOTE_IN: "Their debit note" };

/** A supplier's account: bills, payments, credit / debit notes and what is owed now. */
export default function SupplierAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const manage = can("accounts.manage");
  const [range, setRange] = useState({ from: "", to: "" });
  const [d, setD] = useState<any>(null);
  const [reasons, setReasons] = useState<{ supplier: string[]; supplierDebit: string[] }>({ supplier: [], supplierDebit: [] });
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState<"" | "pay" | "cn" | "dn" | "opening">("");
  const [useOf, setUseOf] = useState<any>(null);
  const [cancel, setCancel] = useState<any>(null);
  const load = useCallback(() => {
    const q = new URLSearchParams(Object.entries(range).filter(([, v]) => v) as any);
    api<any>(`/api/suppliers/${id}/statement?${q}`).then(setD).catch((e) => setErr(e.message));
  }, [id, range]);
  useEffect(load, [load]);
  useEffect(() => {
    api<any>("/api/credit-notes?reasons=1").then((r) => setReasons({ supplier: r.reasons?.supplier || [], supplierDebit: r.reasons?.supplierDebit || [] })).catch(() => {});
  }, []);
  const done = (m: string) => {
    setMsg(m);
    load();
  };
  if (err && !d) return <Notice>{err}</Notice>;
  if (!d) return <Skeleton className="h-96" />;
  const s = d.supplier;
  const sup = { id: String(s._id), name: s.name };
  return (
    <div className="animate-fade-up space-y-4">
      <Link href="/supplier-payments" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Supplier payments
      </Link>
      <PageHeader
        eyebrow="Supplier account"
        title={s.name}
        description={[s.city, s.gstin && `GSTIN ${s.gstin}`, s.phone].filter(Boolean).join(" · ")}
        actions={
          manage && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setForm("opening")} id="open-supplier-opening">
                <Landmark className="h-4 w-4" /> Opening balance
              </Button>
              <Button variant="outline" onClick={() => setForm("cn")} id="open-supplier-cn">
                <ReceiptText className="h-4 w-4" /> Credit note received
              </Button>
              <Button variant="outline" onClick={() => setForm("dn")} id="open-supplier-dn">
                <FileMinus className="h-4 w-4" /> Debit note
              </Button>
              <Button onClick={() => setForm("pay")} id="open-supplier-pay">
                <Plus className="h-4 w-4" /> Pay
              </Button>
            </div>
          )
        }
      />
      {err && <Notice>{err}</Notice>}
      {msg && <Notice tone="success">{msg}</Notice>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Billed"
          value={rupeesShort(d.totals.billed + (d.totals.debitNotesIn || 0))}
          sub={`${d.rows.filter((r: any) => r.kind === "BILL").length} bill(s)${d.totals.debitNotesIn ? ` · their debit notes ${rupees(d.totals.debitNotesIn)}` : ""}`}
        />
        <StatCard label="Paid" value={rupeesShort(d.totals.paid)} tone="emerald" sub={d.totals.onAccount > 0 ? `${rupees(d.totals.onAccount)} on account` : undefined} />
        <StatCard label="Notes — we owe less" value={rupeesShort(d.totals.creditNotes + (d.totals.debitNotes || 0))} sub={`their CN ${rupees(d.totals.creditNotes)} · our DN ${rupees(d.totals.debitNotes || 0)}`} tone="brand" />
        <StatCard
          label={d.totals.balance < 0 ? "Advance with supplier" : "Owed now"}
          value={rupeesShort(Math.abs(d.totals.balance))}
          sub={d.totals.advance > 0 ? [d.totals.onAccount > 0 && `${rupees(d.totals.onAccount)} on account`, d.totals.advance - d.totals.onAccount > 0 && `${rupees(d.totals.advance - d.totals.onAccount)} advance`].filter(Boolean).join(" · ") + " — not yet used on a bill" : `${d.unpaid.length} unpaid bill(s)`}
          tone={d.totals.balance > 0 ? "amber" : d.totals.balance < 0 ? "sky" : "slate"}
        />
      </div>

      {d.unpaid.length > 0 && (
        <Card className="overflow-x-auto">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Unpaid bills (oldest first — payments are set against these in this order)</CardTitle>
          </CardHeader>
          <table className="w-full min-w-[560px] text-sm" id="unpaid-bills">
            <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Bill</th>
                <th className="px-3 py-2">Supplier invoice</th>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-right">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {d.unpaid.map((b: any) => (
                <tr key={b._id}>
                  <td className="px-3 py-2">
                    <Link href={`/purchases/${b._id}`} className="font-mono text-xs font-semibold text-brand-700">
                      {b.purchaseCode}
                    </Link>
                  </td>
                  <td className="px-3 py-2">{b.invoiceNumber}</td>
                  <td className="px-3 py-2">{dt(b.invoiceDate)}</td>
                  <td className="px-3 py-2 text-right tabular">{rupees(b.total)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular text-amber-700">{rupees(b.due)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card className="overflow-x-auto">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="text-sm">Account statement</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" className="h-8 w-36 text-xs" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From" />
            <span className="text-xs text-slate-400">to</span>
            <Input type="date" className="h-8 w-36 text-xs" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To" />
          </div>
        </CardHeader>
        <table className="w-full min-w-[820px] text-sm" id="supplier-statement">
          <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Entry</th>
              <th className="px-3 py-2">Reference · details</th>
              <th className="px-3 py-2 text-right">Bill (we owe more)</th>
              <th className="px-3 py-2 text-right">Paid / credit (we owe less)</th>
              <th className="px-3 py-2 text-right">Balance</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {range.from && (
              <tr className="bg-slate-50/60 text-xs">
                <td className="px-3 py-2" colSpan={5}>
                  Balance before {dt(range.from)}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular">{rupees(d.opening)}</td>
                <td />
              </tr>
            )}
            {d.rows.map((r: any, i: number) => (
              <tr key={i}>
                <td className="whitespace-nowrap px-3 py-2">{dt(r.date)}</td>
                <td className="px-3 py-2">
                  <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", r.kind === "BILL" || r.kind === "OPENING" || r.kind === "DEBIT_NOTE_IN" ? "bg-amber-50 text-amber-800" : r.kind === "CREDIT_NOTE" || r.kind === "DEBIT_NOTE" ? "bg-brand-50 text-brand-800" : "bg-emerald-50 text-emerald-800")}>{KIND[r.kind]}</span>
                  {r.onAccount && <span className="ml-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800">On account</span>}
                </td>
                <td className="px-3 py-2">
                  {r.kind === "BILL" ? (
                    <Link href={`/purchases/${r.id}`} className="font-mono text-xs font-semibold text-brand-700">
                      {r.reference}
                    </Link>
                  ) : (
                    <span className="font-mono text-xs font-semibold">{r.reference}</span>
                  )}
                  <span className="block text-xs text-slate-500">
                    {r.detail}
                    {r.unused > 0 && !r.onAccount ? ` · ${rupees(r.unused)} not yet used` : ""}
                    {r.kind === "DEBIT_NOTE_IN" ? (r.due > 0 ? ` · ${rupees(r.due)} still to pay` : " · paid") : ""}
                  </span>
                </td>
                <td className="px-3 py-2 text-right tabular">{r.credit ? rupees(r.credit) : ""}</td>
                <td className="px-3 py-2 text-right tabular">{r.debit ? rupees(r.debit) : ""}</td>
                <td className={cn("px-3 py-2 text-right font-semibold tabular", r.balance < 0 && "text-sky-700")}>{r.balance < 0 ? `Adv ${rupees(-r.balance)}` : rupees(r.balance)}</td>
                <td className="px-3 py-2 text-right">
                  {manage && r.id && ["PAYMENT", "CREDIT_NOTE", "DEBIT_NOTE", "DEBIT_NOTE_IN"].includes(r.kind) && (
                    <div className="flex justify-end gap-1">
                      {r.kind !== "DEBIT_NOTE_IN" && (
                        <Button size="sm" variant="ghost" onClick={() => setUseOf(r)} className="whitespace-nowrap">
                          {r.onAccount ? "Set against bills" : "Change"}
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setCancel(r)}>
                        Cancel
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {d.rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                  Nothing on this account yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <SupplierPaymentForm open={form === "pay"} onClose={() => setForm("")} onSaved={done} supplier={sup} />
      <SupplierCreditNoteForm open={form === "cn"} onClose={() => setForm("")} onSaved={done} supplier={sup} reasons={reasons.supplier} />
      <SupplierDebitNoteForm open={form === "dn"} onClose={() => setForm("")} onSaved={done} supplier={sup} reasons={reasons.supplierDebit} />
      <EntryUseForm open={!!useOf} onClose={() => setUseOf(null)} onSaved={done} entry={useOf} supplierId={id} />
      <SupplierOpeningForm open={form === "opening"} onClose={() => setForm("")} onSaved={done} supplier={sup} current={d.openingEntry} />
      <CancelEntry
        open={!!cancel}
        title={cancel ? `Cancel ${KIND[cancel.kind].toLowerCase()} ${cancel.reference}` : ""}
        onClose={() => setCancel(null)}
        onConfirm={async (reason) => {
          await api(`/api/supplier-entries/${cancel.id}`, { method: "DELETE", json: { reason } });
          done(`${cancel.reference} cancelled`);
        }}
      />
    </div>
  );
}
