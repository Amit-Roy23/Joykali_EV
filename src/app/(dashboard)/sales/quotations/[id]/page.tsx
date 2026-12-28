"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Check, Copy, Download, FilePen, Loader2, MessageCircle, Receipt, RotateCcw, Send, X } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { PageHeader, Skeleton } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, dt, Notice, ReasonModal, rupees } from "@/components/workflow";
import { STATE_NAMES } from "@/lib/gstDocs";

const dmy = (ymd: string) => ymd.split("-").reverse().join("-");

export default function QuotationPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <QuotationView />
    </Suspense>
  );
}

function QuotationView() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(sp.get("saved") ? "Quotation saved. Download the PDF or share it, then mark it sent." : null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<null | "REJECT" | "CANCEL">(null);
  const [convert, setConvert] = useState(false);
  const [ref, setRef] = useState("");
  const load = useCallback(() => {
    api<any>(`/api/quotations/${id}`).then(setQ).catch((e) => setErr(e.message));
  }, [id]);
  useEffect(load, [load]);

  const act = async (action: string, extra: any = {}, ok?: string) => {
    setErr(null);
    setMsg(null);
    setBusy(true);
    try {
      const r = await api<any>(`/api/quotations/${id}`, { method: "PATCH", json: { action, ...extra } });
      if (action === "REVISE" || action === "COPY") {
        router.push(`/sales/quotations/${r._id}/edit`);
        return true;
      }
      setMsg(ok || "Updated");
      load();
      return true;
    } catch (e: any) {
      setErr(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (err && !q) return <Notice>{err}</Notice>;
  if (!q) return <Skeleton className="h-96" />;
  const s = q.status;
  const live = s === "DRAFT" || s === "SENT" || s === "ACCEPTED";
  const vehicleLines = q.lines.filter((l: any) => l.kind === "MODEL");
  // one vehicle to a retail customer → the sale form can be filled from it
  const canRecordSale = q.canSell && q.party.kind === "CUSTOMER" && vehicleLines.length === 1 && vehicleLines[0].qty === 1 && (s === "SENT" || s === "ACCEPTED");
  const waText = encodeURIComponent(
    `Dear ${q.party.name},\nQuotation ${q.code} from us: ${q.lines.map((l: any) => `${l.description} × ${l.qty}`).join(", ")}.\nQuoted total: ${rupees(q.total)} (GST included).\nValid until ${dmy(q.validUntil)}.\nThank you.`
  );
  const tax = q.lines.reduce((t: number, l: any) => t + l.tax, 0);

  return (
    <div className="animate-fade-up mx-auto max-w-4xl space-y-4">
      <PageHeader
        eyebrow="Sales · Quotations"
        title={q.code}
        description={`${q.party.name} · ${dmy(q.date)} · valid until ${dmy(q.validUntil)} · by ${q.byName}`}
        actions={<StatusBadge status={s} />}
      />
      {msg && <Notice tone="success">{msg}</Notice>}
      {err && <Notice>{err}</Notice>}
      {s === "EXPIRED" && <Notice tone="warning">This quotation is past its valid-until date. Use “Copy as new” to quote again.</Notice>}
      {q.statusNote && (s === "REJECTED" || s === "CANCELLED") && <Notice tone="info">{q.statusNote}</Notice>}
      {s === "CONVERTED" && (
        <Notice tone="success">
          Converted — {q.convertedSale ? <Link className="font-semibold underline" href={`/sales/${q.convertedSale}`}>sale {q.convertedRef}</Link> : q.convertedRef}
        </Notice>
      )}

      <div className="flex flex-wrap gap-2">
        <a href={`/api/quotations/${id}/pdf`}>
          <Button id="q-pdf" variant="outline">
            <Download className="h-4 w-4" /> PDF
          </Button>
        </a>
        {q.party.phone && (
          <a href={`https://wa.me/91${q.party.phone}?text=${waText}`} target="_blank" rel="noreferrer">
            <Button variant="outline">
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </Button>
          </a>
        )}
        {q.canChange && s === "DRAFT" && (
          <Link href={`/sales/quotations/${id}/edit`}>
            <Button id="q-edit" variant="outline">
              <FilePen className="h-4 w-4" /> Edit
            </Button>
          </Link>
        )}
        {q.canChange && s === "DRAFT" && (
          <Button id="q-send" disabled={busy} onClick={() => act("SEND", {}, "Marked as sent to the customer")}>
            <Send className="h-4 w-4" /> Mark sent
          </Button>
        )}
        {q.canChange && (s === "DRAFT" || s === "SENT") && (
          <Button id="q-accept" variant="volt" disabled={busy} onClick={() => act("ACCEPT", {}, "Marked accepted — record the sale or order next")}>
            <Check className="h-4 w-4" /> Customer accepted
          </Button>
        )}
        {canRecordSale && (
          <Link href={`/sales/new?quote=${id}`}>
            <Button id="q-sale" variant="ink">
              <Receipt className="h-4 w-4" /> Record the sale
            </Button>
          </Link>
        )}
        {q.canChange && (s === "SENT" || s === "ACCEPTED") && (
          <Button id="q-convert" variant="outline" disabled={busy} onClick={() => setConvert(true)}>
            <Check className="h-4 w-4" /> Mark converted
          </Button>
        )}
        {q.canChange && (q.storedStatus === "SENT" || q.storedStatus === "ACCEPTED") && (
          <Button id="q-revise" variant="outline" disabled={busy} onClick={() => act("REVISE")}>
            <FilePen className="h-4 w-4" /> Revise
          </Button>
        )}
        <Button id="q-copy" variant="outline" disabled={busy} onClick={() => act("COPY")}>
          <Copy className="h-4 w-4" /> Copy as new
        </Button>
        {q.canChange && s === "REJECTED" && (
          <Button variant="outline" disabled={busy} onClick={() => act("REOPEN", {}, "Reopened")}>
            <RotateCcw className="h-4 w-4" /> Reopen
          </Button>
        )}
        {q.canChange && live && (
          <>
            <Button id="q-reject" variant="ghost" disabled={busy} onClick={() => setAsk("REJECT")}>
              <X className="h-4 w-4" /> Customer declined
            </Button>
            <Button id="q-cancel" variant="ghost" disabled={busy} onClick={() => setAsk("CANCEL")}>
              <X className="h-4 w-4" /> Cancel
            </Button>
          </>
        )}
      </div>

      <Card className="p-5">
        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">For ({q.party.kind.toLowerCase()})</p>
            <p className="font-semibold">{q.party.name}</p>
            {q.party.contactPerson && <p>Attn: {q.party.contactPerson}</p>}
            {q.party.address && <p className="text-slate-600">{q.party.address}</p>}
            <p className="text-slate-600">{[q.party.phone, q.party.email].filter(Boolean).join(" · ")}</p>
            <p className="text-slate-600">
              GSTIN {q.party.gstin || "unregistered"} · {STATE_NAMES[q.party.stateCode] || q.party.stateCode}
            </p>
          </div>
          <div className="sm:text-right">
            {q.subject && <p className="font-semibold">{q.subject}</p>}
            <p className="text-slate-600">Price list: {q.priceList.toLowerCase()}</p>
            <p className="text-slate-600">{q.interState ? "IGST (other state)" : "CGST + SGST"}</p>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Description</TableHead>
                <TableHead>HSN</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Discount</TableHead>
                <TableHead className="text-right">GST</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {q.lines.map((l: any, i: number) => (
                <TableRow key={i}>
                  <TableCell className="text-sm">
                    {l.description}
                    {l.spec && <p className="text-[11px] text-slate-500">{l.spec}</p>}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{l.hsn}</TableCell>
                  <TableCell className="text-right tabular">
                    {l.qty} {l.unit}
                  </TableCell>
                  <TableCell className="text-right tabular">{rupees(l.rate)}</TableCell>
                  <TableCell className="text-right tabular">{l.discount ? rupees(l.discount) : "—"}</TableCell>
                  <TableCell className="text-right tabular">{l.nonGst ? "Non-GST" : `${l.gstRate}%`}</TableCell>
                  <TableCell className="text-right font-semibold tabular">{rupees(l.taxable)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <dl className="ml-auto max-w-sm space-y-1 p-5 text-sm">
          <div className="flex justify-between">
            <dt>Value before GST</dt>
            <dd className="tabular">{rupees(q.taxable)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>{q.interState ? "IGST" : "CGST + SGST"}</dt>
            <dd className="tabular">{rupees(tax)}</dd>
          </div>
          {q.extras.map((e: any) => (
            <div key={e.label} className="flex justify-between">
              <dt>{e.label}</dt>
              <dd className="tabular">{rupees(e.amount)}</dd>
            </div>
          ))}
          <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-bold">
            <dt>Quoted total</dt>
            <dd className="tabular" id="q-view-total">{rupees(q.total)}</dd>
          </div>
        </dl>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-5 text-sm">
          <p className="mb-1 font-semibold">Terms</p>
          <ol className="list-decimal space-y-0.5 pl-5 text-slate-600">
            {q.terms.map((t: string, i: number) => (
              <li key={i}>{t}</li>
            ))}
          </ol>
          {q.notes && <p className="mt-3 whitespace-pre-line text-slate-600">{q.notes}</p>}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">History</CardTitle>
          </CardHeader>
          <ul className="space-y-1.5 px-5 pb-5 text-xs">
            {q.history.map((h: any, i: number) => (
              <li key={i} className="flex justify-between gap-2">
                <span>
                  <b>{h.status.toLowerCase()}</b> {h.note ? `— ${h.note}` : ""}
                </span>
                <span className="shrink-0 text-slate-500">
                  {h.byName} · {dt(h.at, true)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <ReasonModal
        open={!!ask}
        title={ask === "REJECT" ? "Customer declined" : "Cancel quotation"}
        description={ask === "REJECT" ? "Why did the customer say no? (price, bought elsewhere, not now …)" : "Why is this quotation being cancelled?"}
        confirmLabel={ask === "REJECT" ? "Mark declined" : "Cancel quotation"}
        onClose={() => setAsk(null)}
        onConfirm={async (note) => {
          await api(`/api/quotations/${id}`, { method: "PATCH", json: { action: ask, note } });
          setAsk(null);
          setMsg(ask === "REJECT" ? "Marked declined" : "Cancelled");
          load();
        }}
      />
      <Modal isOpen={convert} onClose={() => setConvert(false)} title="Mark converted" description="The sale invoice or dealer order made from this quotation.">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Invoice / order number</Label>
            <Input id="q-ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. JKI/2026-27/0123 or JKO/2026-27/0045" />
          </div>
          {err && <Notice>{err}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConvert(false)}>
              Back
            </Button>
            <Button
              id="q-ref-save"
              disabled={busy}
              onClick={async () => {
                if (await act("CONVERT", { ref }, "Marked converted")) setConvert(false);
              }}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Save
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
