"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Skeleton, StatCard } from "@/components/ui/kit";
import { AccountsTabs } from "@/components/accounts";
import { api, dt, Notice, rupees, rupeesShort } from "@/components/workflow";
import { today } from "@/components/payments";
import { CancelEntry, PartnerCreditNoteForm, SupplierCreditNoteForm } from "@/components/supplierAccounts";

const fyStart = () => {
  const t = today();
  const y = Number(t.slice(0, 4)) - (Number(t.slice(5, 7)) < 4 ? 1 : 0);
  return `${y}-04-01`;
};

/** Credit notes given to dealers / distributors and received from suppliers. */
export default function CreditNotesPage() {
  const [tab, setTab] = useState<"given" | "received">("given");
  const [f, setF] = useState({ from: fyStart(), to: today() });
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState<"" | "give" | "receive">("");
  const [cancel, setCancel] = useState<any>(null);
  const load = useCallback(() => {
    api<any>(`/api/credit-notes?from=${f.from}&to=${f.to}`).then(setD).catch((e) => setErr(e.message));
  }, [f]);
  useEffect(load, [load]);
  const done = (m: string) => {
    setMsg(m);
    load();
  };
  return (
    <div className="animate-fade-up space-y-4">
      <AccountsTabs />
      <PageHeader
        eyebrow="Accounts"
        title="Credit notes"
        description="Credit notes given to dealers and distributors (defect, rate difference, scheme, goods returned) reduce what they owe. Credit notes received from suppliers reduce what we owe them."
        actions={
          d && (
            <div className="flex flex-wrap gap-2">
              {d.canRecordSupplier && (
                <Button variant="outline" onClick={() => setForm("receive")} id="open-receive-cn">
                  <ArrowDownLeft className="h-4 w-4" /> From a supplier
                </Button>
              )}
              {d.canGive && (
                <Button onClick={() => setForm("give")} id="open-give-cn">
                  <ArrowUpRight className="h-4 w-4" /> Give to a dealer
                </Button>
              )}
            </div>
          )
        }
      />
      {err && <Notice>{err}</Notice>}
      {msg && <Notice tone="success">{msg}</Notice>}
      {!d ? (
        <Skeleton className="h-64" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Given to partners" value={rupeesShort(d.totals.given)} sub={`GST ${rupees(d.totals.givenGst)}`} tone="amber" />
            <StatCard label="Received from suppliers" value={rupeesShort(d.totals.received)} sub={`GST ${rupees(d.totals.receivedGst)}`} tone="emerald" />
            <StatCard label="Notes given" value={d.given.filter((g: any) => !g.cancelled).length} sub="in the period" tone="slate" />
            <StatCard label="Notes received" value={d.received.filter((r: any) => r.status === "ACTIVE").length} sub="in the period" tone="slate" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              {(
                [
                  ["given", "Given to dealers / distributors"],
                  ["received", "Received from suppliers"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} id={`cn-tab-${k}`} onClick={() => setTab(k)} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", tab === k ? "bg-ink-900 text-white" : "text-slate-600")}>
                  {l}
                </button>
              ))}
            </div>
            <Input type="date" className="h-9 w-40" value={f.from} max={f.to} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From" />
            <span className="text-slate-400">to</span>
            <Input type="date" className="h-9 w-40" value={f.to} max={today()} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To" />
          </div>

          {tab === "given" ? (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm" id="cn-given">
                <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Credit note</th>
                    <th className="px-3 py-2">To</th>
                    <th className="px-3 py-2">Reason</th>
                    <th className="px-3 py-2 text-right">GST</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {d.given.map((r: any) => (
                    <tr key={r._id} className={r.cancelled ? "text-slate-400" : ""}>
                      <td className="whitespace-nowrap px-3 py-2">{dt(r.date)}</td>
                      <td className={cn("px-3 py-2 font-mono text-xs font-semibold", r.cancelled && "line-through")}>{r.reference}</td>
                      <td className="px-3 py-2">
                        <Link href={r.partyType === "DEALER" ? `/dealers/${r.party}` : `/distributors/${r.party}`} className="font-medium text-brand-700 hover:underline">
                          {r.partyName}
                        </Link>
                        <span className="block text-xs text-slate-500">{r.partyType === "DEALER" ? "Dealer" : "Distributor"}</span>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {r.reason}
                        {r.against ? ` · against ${r.against}` : ""}
                        {!r.manual && <span className="block text-slate-400">made by the system</span>}
                        {r.cancelled && <span className="block">cancelled</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular">{r.gst ? rupees(r.gst) : "—"}</td>
                      <td className={cn("px-3 py-2 text-right font-semibold tabular", r.cancelled && "line-through")}>{rupees(r.amount)}</td>
                      <td className="px-3 py-2 text-right">
                        {d.canGive && r.manual && !r.cancelled && (
                          <Button size="sm" variant="ghost" onClick={() => setCancel({ side: "partner", id: r._id, ref: r.reference })}>
                            Cancel
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {d.given.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                        No credit notes given in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm" id="cn-received">
                <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Our ref · their CN no.</th>
                    <th className="px-3 py-2">Supplier</th>
                    <th className="px-3 py-2">Reason · bill</th>
                    <th className="px-3 py-2 text-right">GST</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {d.received.map((r: any) => (
                    <tr key={r._id} className={r.status === "CANCELLED" ? "text-slate-400" : ""}>
                      <td className="whitespace-nowrap px-3 py-2">{dt(r.date)}</td>
                      <td className="px-3 py-2">
                        <span className={cn("font-mono text-xs font-semibold", r.status === "CANCELLED" && "line-through")}>{r.code}</span>
                        <span className="block text-xs text-slate-500">CN {r.supplierRef}</span>
                      </td>
                      <td className="px-3 py-2">
                        <Link href={`/suppliers/${r.supplier?._id}`} className="font-medium text-brand-700 hover:underline">
                          {r.supplier?.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {r.reason}
                        {r.purchase ? ` · ${r.purchase.purchaseCode} (inv ${r.purchase.invoiceNumber})` : ""}
                        {r.narration ? <span className="block text-slate-500">{r.narration}</span> : null}
                        {r.unused > 0 && <span className="block text-sky-700">{rupees(r.unused)} not yet used on a bill</span>}
                        {r.status === "CANCELLED" && <span className="block">cancelled: {r.cancelReason}</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular">{r.gstAmount ? rupees(r.gstAmount) : "—"}</td>
                      <td className={cn("px-3 py-2 text-right font-semibold tabular", r.status === "CANCELLED" && "line-through")}>{rupees(r.amount)}</td>
                      <td className="px-3 py-2 text-right">
                        {d.canRecordSupplier && r.status === "ACTIVE" && (
                          <Button size="sm" variant="ghost" onClick={() => setCancel({ side: "supplier", id: r._id, ref: r.code })}>
                            Cancel
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {d.received.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                        No supplier credit notes in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
      <PartnerCreditNoteForm open={form === "give"} onClose={() => setForm("")} onSaved={done} reasons={d?.reasons?.partner || []} />
      <SupplierCreditNoteForm open={form === "receive"} onClose={() => setForm("")} onSaved={done} reasons={d?.reasons?.supplier || []} />
      <CancelEntry
        open={!!cancel}
        title={cancel ? `Cancel credit note ${cancel.ref}` : ""}
        onClose={() => setCancel(null)}
        onConfirm={async (reason) => {
          await api("/api/credit-notes", { method: "PATCH", json: { side: cancel.side, id: cancel.id, reason } });
          done(`Credit note ${cancel.ref} cancelled`);
        }}
      />
    </div>
  );
}
