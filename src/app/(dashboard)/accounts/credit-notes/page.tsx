"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, FileMinus, FilePlus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Skeleton, StatCard } from "@/components/ui/kit";
import { AccountsTabs } from "@/components/accounts";
import { api, dt, Notice, rupees, rupeesShort } from "@/components/workflow";
import { today } from "@/components/payments";
import { CancelEntry, PartnerCreditNoteForm, PartnerDebitNoteForm, SupplierCreditNoteForm, SupplierDebitNoteForm } from "@/components/supplierAccounts";

const fyStart = () => {
  const t = today();
  const y = Number(t.slice(0, 4)) - (Number(t.slice(5, 7)) < 4 ? 1 : 0);
  return `${y}-04-01`;
};

type Tab = "given" | "debit" | "received" | "supplierDebit" | "supplierDebitIn";
const TABS: Array<[Tab, string]> = [
  ["given", "Credit notes to dealers / distributors"],
  ["debit", "Debit notes to dealers / distributors"],
  ["received", "Credit notes from suppliers"],
  ["supplierDebit", "Our debit notes on suppliers"],
  ["supplierDebitIn", "Debit notes from suppliers"],
];

/** Partner rows (credit notes given / debit notes raised on dealers and distributors). */
function PartnerTable({ id, rows, kind, canCancel, onCancel }: { id: string; rows: any[]; kind: "CREDIT" | "DEBIT"; canCancel: boolean; onCancel: (r: any) => void }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-sm" id={id}>
        <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
          <tr>
            <th className="px-3 py-2">Date</th>
            <th className="px-3 py-2">{kind === "DEBIT" ? "Debit note" : "Credit note"}</th>
            <th className="px-3 py-2">{kind === "DEBIT" ? "On" : "To"}</th>
            <th className="px-3 py-2">Reason</th>
            <th className="px-3 py-2 text-right">GST</th>
            <th className="px-3 py-2 text-right">Amount</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r: any) => (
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
              <td className="px-3 py-2 text-right tabular">{r.nonGst ? <span className="text-xs text-slate-500">Non-GST</span> : r.gst ? rupees(r.gst) : "—"}</td>
              <td className={cn("px-3 py-2 text-right font-semibold tabular", r.cancelled && "line-through")}>{rupees(r.amount)}</td>
              <td className="px-3 py-2 text-right">
                {canCancel && r.manual && !r.cancelled && (
                  <Button size="sm" variant="ghost" onClick={() => onCancel(r)}>
                    Cancel
                  </Button>
                )}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                No {kind === "DEBIT" ? "debit" : "credit"} notes in this period.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </Card>
  );
}

/** Supplier rows (credit notes received / debit notes raised on suppliers). */
function SupplierTable({ id, rows, kind, canCancel, onCancel }: { id: string; rows: any[]; kind: "CREDIT" | "DEBIT" | "DEBIT_IN"; canCancel: boolean; onCancel: (r: any) => void }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[860px] text-sm" id={id}>
        <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
          <tr>
            <th className="px-3 py-2">Date</th>
            <th className="px-3 py-2">{kind === "DEBIT" ? "Our debit note" : kind === "DEBIT_IN" ? "Our ref · their DN no." : "Our ref · their CN no."}</th>
            <th className="px-3 py-2">Supplier</th>
            <th className="px-3 py-2">Reason · bill</th>
            <th className="px-3 py-2 text-right">GST</th>
            <th className="px-3 py-2 text-right">{kind === "DEBIT_IN" ? "We owe more" : "We owe less"}</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r: any) => (
            <tr key={r._id} className={r.status === "CANCELLED" ? "text-slate-400" : ""}>
              <td className="whitespace-nowrap px-3 py-2">{dt(r.date)}</td>
              <td className="px-3 py-2">
                <span className={cn("font-mono text-xs font-semibold", r.status === "CANCELLED" && "line-through")}>{r.code}</span>
                {r.supplierRef && <span className="block text-xs text-slate-500">{kind === "DEBIT" ? "their ref" : kind === "DEBIT_IN" ? "DN" : "CN"} {r.supplierRef}</span>}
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
                {r.unused > 0 && <span className="block text-sky-700">{r.onAccount ? `${rupees(r.unused)} on account` : `${rupees(r.unused)} not yet used on a bill`}</span>}
                {kind === "DEBIT_IN" && r.status === "ACTIVE" && <span className={cn("block", r.due > 0 ? "text-amber-700" : "text-emerald-700")}>{r.due > 0 ? `${rupees(r.due)} still to pay` : "Paid"}</span>}
                {r.status === "CANCELLED" && <span className="block">cancelled: {r.cancelReason}</span>}
              </td>
              <td className="px-3 py-2 text-right tabular">{r.nonGst ? <span className="text-xs text-slate-500">Non-GST</span> : r.gstAmount ? rupees(r.gstAmount) : "—"}</td>
              <td className={cn("px-3 py-2 text-right font-semibold tabular", r.status === "CANCELLED" && "line-through")}>{rupees(r.amount)}</td>
              <td className="px-3 py-2 text-right">
                {canCancel && r.status === "ACTIVE" && (
                  <Button size="sm" variant="ghost" onClick={() => onCancel(r)}>
                    Cancel
                  </Button>
                )}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                {kind === "DEBIT_IN" ? "No debit notes from suppliers in this period." : `No supplier ${kind === "DEBIT" ? "debit" : "credit"} notes in this period.`}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </Card>
  );
}

/** Credit and debit notes: to / on dealers and distributors, from / on suppliers. */
export default function CreditNotesPage() {
  const [tab, setTab] = useState<Tab>("given");
  const [f, setF] = useState({ from: fyStart(), to: today() });
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState<"" | "give" | "partnerDebit" | "receive" | "supplierDebit">("");
  const [cancel, setCancel] = useState<any>(null);
  const load = useCallback(() => {
    api<any>(`/api/credit-notes?from=${f.from}&to=${f.to}`).then(setD).catch((e) => setErr(e.message));
  }, [f]);
  useEffect(load, [load]);
  // open a form straight from a link (e.g. /accounts/credit-notes?new=partnerDebit)
  useEffect(() => {
    const n = new URLSearchParams(window.location.search).get("new");
    if (n && ["give", "partnerDebit", "receive", "supplierDebit"].includes(n)) setForm(n as any);
  }, []);
  const done = (m: string) => {
    setMsg(m);
    load();
  };
  const what = (c: any) => (c?.kind === "DEBIT" ? "debit note" : "credit note");
  return (
    <div className="animate-fade-up space-y-4">
      <AccountsTabs />
      <PageHeader
        eyebrow="Accounts"
        title="Credit & debit notes"
        description="Dealers / distributors: our credit notes reduce what they owe, our debit notes add to it. Suppliers: their credit notes and our debit notes reduce what we owe them; their debit notes to us add to it."
        actions={
          d && (
            <div className="flex flex-wrap gap-2">
              {d.canRecordSupplier && (
                <>
                  <Button variant="outline" onClick={() => setForm("receive")} id="open-receive-cn">
                    <ArrowDownLeft className="h-4 w-4" /> Credit note from supplier
                  </Button>
                  <Button variant="outline" onClick={() => setForm("supplierDebit")} id="open-supplier-dn">
                    <FileMinus className="h-4 w-4" /> Supplier debit note
                  </Button>
                </>
              )}
              {d.canGive && (
                <>
                  <Button variant="outline" onClick={() => setForm("partnerDebit")} id="open-partner-dn">
                    <FilePlus className="h-4 w-4" /> Debit note to dealer
                  </Button>
                  <Button onClick={() => setForm("give")} id="open-give-cn">
                    <ArrowUpRight className="h-4 w-4" /> Credit note to dealer
                  </Button>
                </>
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
            <StatCard label="Credit notes to partners" value={rupeesShort(d.totals.given)} sub={`GST ${rupees(d.totals.givenGst)}`} tone="amber" />
            <StatCard label="Debit notes to partners" value={rupeesShort(d.totals.debitNotes || 0)} sub={`GST ${rupees(d.totals.debitNotesGst || 0)}`} tone="emerald" />
            <StatCard label="Credit notes from suppliers" value={rupeesShort(d.totals.received)} sub={`GST ${rupees(d.totals.receivedGst)}`} tone="brand" />
            <StatCard label="Supplier debit notes" value={rupeesShort((d.totals.supplierDebitNotes || 0) + (d.totals.supplierDebitNotesIn || 0))} sub={`ours on them ${rupees(d.totals.supplierDebitNotes || 0)} (owe less) · theirs to us ${rupees(d.totals.supplierDebitNotesIn || 0)} (owe more)`} tone="sky" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1">
              {TABS.map(([k, l]) => (
                <button key={k} id={`cn-tab-${k}`} onClick={() => setTab(k)} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", tab === k ? "bg-ink-900 text-white" : "text-slate-600")}>
                  {l}
                </button>
              ))}
            </div>
            <Input type="date" className="h-9 w-40" value={f.from} max={f.to} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From" />
            <span className="text-slate-400">to</span>
            <Input type="date" className="h-9 w-40" value={f.to} max={today()} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To" />
          </div>

          {tab === "given" && <PartnerTable id="cn-given" rows={d.given} kind="CREDIT" canCancel={d.canGive} onCancel={(r) => setCancel({ side: "partner", kind: "CREDIT", id: r._id, ref: r.reference })} />}
          {tab === "debit" && <PartnerTable id="dn-given" rows={d.debitNotes || []} kind="DEBIT" canCancel={d.canGive} onCancel={(r) => setCancel({ side: "partner", kind: "DEBIT", id: r._id, ref: r.reference })} />}
          {tab === "received" && <SupplierTable id="cn-received" rows={d.received} kind="CREDIT" canCancel={d.canRecordSupplier} onCancel={(r) => setCancel({ side: "supplier", kind: "CREDIT", id: r._id, ref: r.code })} />}
          {tab === "supplierDebit" && <SupplierTable id="dn-supplier" rows={d.supplierDebitNotes || []} kind="DEBIT" canCancel={d.canRecordSupplier} onCancel={(r) => setCancel({ side: "supplier", kind: "DEBIT", id: r._id, ref: r.code })} />}
          {tab === "supplierDebitIn" && <SupplierTable id="dn-supplier-in" rows={d.supplierDebitNotesIn || []} kind="DEBIT_IN" canCancel={d.canRecordSupplier} onCancel={(r) => setCancel({ side: "supplier", kind: "DEBIT", id: r._id, ref: r.code })} />}
        </>
      )}
      <PartnerCreditNoteForm open={form === "give"} onClose={() => setForm("")} onSaved={(m) => (setTab("given"), done(m))} reasons={d?.reasons?.partner || []} />
      <PartnerDebitNoteForm open={form === "partnerDebit"} onClose={() => setForm("")} onSaved={(m) => (setTab("debit"), done(m))} reasons={d?.reasons?.partnerDebit || []} />
      <SupplierCreditNoteForm open={form === "receive"} onClose={() => setForm("")} onSaved={(m) => (setTab("received"), done(m))} reasons={d?.reasons?.supplier || []} />
      <SupplierDebitNoteForm open={form === "supplierDebit"} onClose={() => setForm("")} onSaved={(m) => (setTab(/^Supplier's/.test(m) ? "supplierDebitIn" : "supplierDebit"), done(m))} reasons={d?.reasons?.supplierDebit || []} />
      <CancelEntry
        open={!!cancel}
        title={cancel ? `Cancel ${what(cancel)} ${cancel.ref}` : ""}
        onClose={() => setCancel(null)}
        onConfirm={async (reason) => {
          await api("/api/credit-notes", { method: "PATCH", json: { side: cancel.side, kind: cancel.kind, id: cancel.id, reason } });
          done(`${what(cancel)[0].toUpperCase()}${what(cancel).slice(1)} ${cancel.ref} cancelled`);
        }}
      />
    </div>
  );
}
