"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileMinus, Plus, ReceiptText } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader, Skeleton, StatCard } from "@/components/ui/kit";
import { useSession } from "@/components/layout/session";
import { api, dt, Notice, rupees, rupeesShort } from "@/components/workflow";
import { today } from "@/components/payments";
import { CancelEntry, SupplierCreditNoteForm, SupplierDebitNoteForm, SupplierPaymentForm } from "@/components/supplierAccounts";

const monthStart = () => `${today().slice(0, 7)}-01`;

/** Money paid to suppliers, and what is owed to each supplier now. */
export default function SupplierPaymentsPage() {
  const { can } = useSession();
  const manage = can("accounts.manage");
  const [tab, setTab] = useState<"paid" | "balances">("paid");
  const [f, setF] = useState({ from: monthStart(), to: today() });
  const [reg, setReg] = useState<any>(null);
  const [bal, setBal] = useState<any[] | null>(null);
  const [reasons, setReasons] = useState<{ supplier: string[]; supplierDebit: string[] }>({ supplier: [], supplierDebit: [] });
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState<"" | "pay" | "cn" | "dn">("");
  const [cancel, setCancel] = useState<any>(null);
  const load = useCallback(() => {
    api<any>(`/api/supplier-payments?from=${f.from}&to=${f.to}`).then(setReg).catch((e) => setErr(e.message));
    api<any[]>("/api/supplier-payments/balances").then(setBal).catch((e) => setErr(e.message));
  }, [f]);
  useEffect(load, [load]);
  useEffect(() => {
    api<any>("/api/credit-notes?reasons=1").then((d) => setReasons({ supplier: d.reasons?.supplier || [], supplierDebit: d.reasons?.supplierDebit || [] })).catch(() => {});
  }, []);
  const owed = (bal || []).reduce((s, r) => s + Math.max(0, r.balance), 0);
  const advance = (bal || []).reduce((s, r) => s + r.advance, 0);
  const done = (m: string) => {
    setMsg(m);
    load();
  };
  return (
    <div className="animate-fade-up space-y-4">
      <PageHeader
        eyebrow="Purchases & accounts"
        title="Supplier payments"
        description="Money paid to suppliers — how much, how (NEFT, RTGS, IMPS, UPI, cheque, cash), the reference and the account it went from. Each payment is set against the oldest unpaid bills (or kept on account if you choose); anything extra stays as an advance for the next bill."
        actions={
          manage && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setForm("cn")} id="open-supplier-cn">
                <ReceiptText className="h-4 w-4" /> Credit note received
              </Button>
              <Button variant="outline" onClick={() => setForm("dn")} id="open-supplier-dn">
                <FileMinus className="h-4 w-4" /> Debit note
              </Button>
              <Button onClick={() => setForm("pay")} id="open-supplier-pay">
                <Plus className="h-4 w-4" /> Pay supplier
              </Button>
            </div>
          )
        }
      />
      {err && <Notice>{err}</Notice>}
      {msg && <Notice tone="success">{msg}</Notice>}
      {!reg || !bal ? (
        <Skeleton className="h-64" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Paid in period" value={rupeesShort(reg.total)} sub={`${reg.count} payment(s)`} tone="emerald" />
            <StatCard label="Owed to suppliers now" value={rupeesShort(owed)} sub={`${bal.filter((r) => r.balance > 0).length} supplier(s)`} tone={owed ? "amber" : "slate"} />
            <StatCard label="Advance with suppliers" value={rupeesShort(advance)} sub="used on their next bills" tone={advance ? "sky" : "slate"} />
            <StatCard label="Notes — we owe less" value={rupeesShort(bal.reduce((s, r) => s + r.creditNotes + (r.debitNotes || 0), 0))} sub={`their CN ${rupeesShort(bal.reduce((s, r) => s + r.creditNotes, 0))} · our DN ${rupeesShort(bal.reduce((s, r) => s + (r.debitNotes || 0), 0))} · their DN +${rupeesShort(bal.reduce((s, r) => s + (r.debitNotesIn || 0), 0))}`} tone="brand" />
          </div>
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1">
            {(
              [
                ["paid", "Payments made"],
                ["balances", "Supplier balances"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} id={`sp-tab-${k}`} onClick={() => setTab(k)} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", tab === k ? "bg-ink-900 text-white" : "text-slate-600")}>
                {l}
              </button>
            ))}
          </div>

          {tab === "paid" && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Input type="date" className="h-9 w-40" value={f.from} max={f.to} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From" />
                <span className="text-slate-400">to</span>
                <Input type="date" className="h-9 w-40" value={f.to} max={today()} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To" />
              </div>
              <Card className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm" id="supplier-pay-table">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Payment</th>
                      <th className="px-3 py-2">Supplier</th>
                      <th className="px-3 py-2">Mode · reference</th>
                      <th className="px-3 py-2">From</th>
                      <th className="px-3 py-2">Set against</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reg.rows.map((r: any) => (
                      <tr key={r._id} className={r.status === "CANCELLED" ? "text-slate-400 line-through" : ""}>
                        <td className="whitespace-nowrap px-3 py-2">{dt(r.date)}</td>
                        <td className="px-3 py-2 font-mono text-xs font-semibold">{r.code}</td>
                        <td className="px-3 py-2">
                          <Link href={`/suppliers/${r.supplier?._id}`} className="font-medium text-brand-700 hover:underline">
                            {r.supplier?.name}
                          </Link>
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant="secondary">{r.mode}</Badge> <span className="font-mono text-xs">{r.utr || ""}</span>
                        </td>
                        <td className="px-3 py-2 text-xs">{r.account?.name || "—"}</td>
                        <td className="px-3 py-2 text-xs">
                          {(r.allocations || []).map((a: any, i: number) => (
                            <span key={i} className="block">
                              {a.purchase ? `${a.purchase.purchaseCode} · inv ${a.purchase.invoiceNumber}` : "Opening balance"}: {rupees(a.amount)}
                            </span>
                          ))}
                          {r.unused > 0 && <span className="block text-sky-700">{r.onAccount ? "On account" : "Advance"}: {rupees(r.unused)}</span>}
                          {r.status === "CANCELLED" && <span className="block no-underline">Cancelled: {r.cancelReason}</span>}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular">{rupees(r.amount)}</td>
                        <td className="px-3 py-2 text-right">
                          {manage && r.status === "ACTIVE" && (
                            <Button size="sm" variant="ghost" onClick={() => setCancel(r)}>
                              Cancel
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {reg.rows.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-3 py-4 text-center text-slate-500">
                          No supplier payments in this period.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </Card>
            </>
          )}

          {tab === "balances" && (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm" id="supplier-balance-table">
                <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Supplier</th>
                    <th className="px-3 py-2 text-right">Bills</th>
                    <th className="px-3 py-2 text-right">Billed</th>
                    <th className="px-3 py-2 text-right">Paid</th>
                    <th className="px-3 py-2 text-right">Notes — owe less</th>
                    <th className="px-3 py-2 text-right">Their debit notes — owe more</th>
                    <th className="px-3 py-2 text-right">Owed now</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bal.map((r) => (
                    <tr key={r._id}>
                      <td className="px-3 py-2">
                        <Link href={`/suppliers/${r._id}`} className="font-medium text-brand-700 hover:underline">
                          {r.name}
                        </Link>
                        <span className="block text-xs text-slate-500">{r.city}</span>
                      </td>
                      <td className="px-3 py-2 text-right tabular">{r.bills}</td>
                      <td className="px-3 py-2 text-right tabular">{rupees(r.billed)}</td>
                      <td className="px-3 py-2 text-right tabular">{rupees(r.paid)}</td>
                      <td className="px-3 py-2 text-right tabular">{rupees(r.creditNotes + (r.debitNotes || 0))}</td>
                      <td className="px-3 py-2 text-right tabular">{r.debitNotesIn ? rupees(r.debitNotesIn) : "—"}</td>
                      <td className={cn("px-3 py-2 text-right font-semibold tabular", r.balance > 0 ? "text-amber-700" : r.balance < 0 ? "text-sky-700" : "")}>
                        {r.balance < 0 ? `Advance ${rupees(-r.balance)}` : rupees(r.balance)}
                      </td>
                    </tr>
                  ))}
                  {bal.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                        No suppliers yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
      <SupplierPaymentForm open={form === "pay"} onClose={() => setForm("")} onSaved={done} />
      <SupplierCreditNoteForm open={form === "cn"} onClose={() => setForm("")} onSaved={done} reasons={reasons.supplier} />
      <SupplierDebitNoteForm open={form === "dn"} onClose={() => setForm("")} onSaved={done} reasons={reasons.supplierDebit} />
      <CancelEntry
        open={!!cancel}
        title={cancel ? `Cancel payment ${cancel.code}` : ""}
        onClose={() => setCancel(null)}
        onConfirm={async (reason) => {
          await api(`/api/supplier-entries/${cancel._id}`, { method: "DELETE", json: { reason } });
          done(`Payment ${cancel.code} cancelled`);
        }}
      />
    </div>
  );
}
