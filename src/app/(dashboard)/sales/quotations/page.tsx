"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Plus, Search, Send, Trophy } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, PageHeader, Skeleton, StatCard } from "@/components/ui/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, Notice, rupees, rupeesShort } from "@/components/workflow";

const FILTERS: Array<[string, string]> = [
  ["OPEN", "Open"],
  ["DRAFT", "Draft"],
  ["SENT", "Sent"],
  ["ACCEPTED", "Accepted"],
  ["CONVERTED", "Converted"],
  ["EXPIRED", "Expired"],
  ["REJECTED", "Rejected"],
  ["CANCELLED", "Cancelled"],
  ["ALL", "All"],
];
const dmy = (ymd: string) => ymd.split("-").reverse().join("-");

/** Quotations: price offers to customers, dealers and businesses. */
export default function QuotationsPage() {
  const [status, setStatus] = useState("OPEN");
  const [q, setQ] = useState("");
  const [list, setList] = useState<any[] | null>(null);
  const [all, setAll] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  // ?party=<dealer id>&partyName= — the quotations of one dealer / distributor (from their page)
  const [party, setParty] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("party")) {
      setParty({ id: sp.get("party")!, name: sp.get("partyName") || "this dealer" });
      setStatus("ALL");
    }
  }, []);
  const load = useCallback(() => {
    api<any[]>(`/api/quotations?status=${status}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}${party ? `&party=${party.id}` : ""}`)
      .then(setList)
      .catch((e) => setErr(e.message));
  }, [status, q, party]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    api<any[]>("/api/quotations?status=ALL").then(setAll).catch(() => {});
  }, []);
  const month = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7);
  const open = all.filter((x) => x.status === "DRAFT" || x.status === "SENT" || x.status === "ACCEPTED");
  const thisMonth = all.filter((x) => x.date.slice(0, 7) === month);
  const won = thisMonth.filter((x) => x.status === "CONVERTED" || x.status === "ACCEPTED");
  return (
    <div className="animate-fade-up space-y-4">
      <PageHeader
        eyebrow="Sales"
        title="Quotations"
        description="Price offers for customers, dealers and businesses. A quotation moves no stock or money — once accepted, record the sale from it."
        actions={
          <Link href="/sales/quotations/new">
            <Button id="q-new">
              <Plus className="h-4 w-4" /> New quotation
            </Button>
          </Link>
        }
      />
      {err && <Notice>{err}</Notice>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Open quotations" value={open.length} sub={rupeesShort(open.reduce((t, x) => t + x.total, 0))} icon={Send} />
        <StatCard label="Quoted this month" value={thisMonth.length} sub={rupeesShort(thisMonth.reduce((t, x) => t + x.total, 0))} icon={FileText} tone="slate" />
        <StatCard label="Won this month" value={won.length} sub={thisMonth.length ? `${Math.round((won.length / thisMonth.length) * 100)}% of quotes` : "—"} icon={Trophy} tone="amber" />
      </div>
      {party && (
        <div className="flex items-center gap-2 text-sm" id="q-party-filter">
          <span className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-800">For {party.name}</span>
          <button type="button" className="text-xs font-semibold text-slate-500 underline" onClick={() => { setParty(null); window.history.replaceState(null, "", "/sales/quotations"); }}>
            Show all
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {FILTERS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setStatus(k)}
              className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold", status === k ? "border-ink-900 bg-ink-900 text-white" : "border-slate-200 bg-white text-slate-600")}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:ml-auto sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <Input aria-label="Search quotations" className="pl-8" placeholder="Quotation no., name, phone" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {!list ? (
        <Skeleton className="h-48" />
      ) : list.length === 0 ? (
        <EmptyState icon={FileText} title="No quotations here" description="Make a quotation for a customer, dealer or business." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Quotation</TableHead>
                  <TableHead>For</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>Valid until</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((x) => (
                  <TableRow key={x._id} data-quote={x.code}>
                    <TableCell>
                      <Link href={`/sales/quotations/${x._id}`} className="font-mono text-xs font-semibold text-brand-700 hover:underline">
                        {x.code}
                      </Link>
                      <p className="text-[11px] text-slate-500">
                        {dmy(x.date)} · {x.byName}
                      </p>
                    </TableCell>
                    <TableCell className="text-sm">
                      {x.party.name}
                      <p className="text-[11px] text-slate-500">
                        {(x.party.kind === "DEALER" || x.party.kind === "DISTRIBUTOR") && !x.party.ref ? <span className="font-semibold text-amber-700">new {x.party.kind.toLowerCase()} · </span> : null}
                        {x.party.phone || x.party.kind.toLowerCase()}
                      </p>
                    </TableCell>
                    <TableCell className="max-w-[14rem] truncate text-xs text-slate-600">{(x.lines || []).map((l: any) => l.description).join(", ")}</TableCell>
                    <TableCell className="text-xs">{dmy(x.validUntil)}</TableCell>
                    <TableCell className="text-right font-semibold tabular">{rupees(x.total)}</TableCell>
                    <TableCell>
                      <StatusBadge status={x.status} />
                      {x.convertedRef && <p className="font-mono text-[10px] text-slate-500">{x.convertedRef}</p>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
    </div>
  );
}
