"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader, Skeleton, StatCard } from "@/components/ui/kit";
import { api, dt, Notice } from "@/components/workflow";
import { ClaimsTable, ClaimUpdateForm } from "@/components/warranty";

type Filter = "active" | "expiring" | "expired" | "void" | "all";

/** Warranty register (every vehicle sold to a customer) and the claims made against it. */
export default function WarrantyPage() {
  const [tab, setTab] = useState<"register" | "claims">("register");
  const [filter, setFilter] = useState<Filter>("active");
  const [claimStatus, setClaimStatus] = useState("open");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<any>(null);
  const [claims, setClaims] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [upd, setUpd] = useState<any>(null);
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const load = useCallback(() => {
    setErr(null);
    const s = encodeURIComponent(query);
    api<any>(`/api/warranty?filter=${filter}&q=${s}`).then(setData).catch((e) => setErr(e.message));
    api<any[]>(`/api/warranty/claims?status=${claimStatus}&q=${s}`).then(setClaims).catch((e) => setErr(e.message));
  }, [filter, claimStatus, query]);
  useEffect(load, [load]);
  const openClaims = (claims || []).filter((c) => ["OPEN", "SENT_TO_SUPPLIER"].includes(c.status)).length;
  return (
    <div className="animate-fade-up space-y-4">
      <PageHeader
        eyebrow="After sales"
        title="Warranty"
        description="Every vehicle sold to a customer gets a warranty card from its model's warranty periods (vehicle, motor, battery, charger, controller), starting on the sale date. Find a vehicle by chassis, motor or battery number, customer name or phone, and log a claim when the customer reports a problem."
      />
      {err && <Notice>{err}</Notice>}
      {msg && <Notice tone="success">{msg}</Notice>}
      {!data ? (
        <Skeleton className="h-64" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Under warranty" value={data.counts.active} sub="vehicles with any part covered" tone="emerald" />
            <StatCard label="Ending in 30 days" value={data.counts.expiring} sub="at least one part" tone={data.counts.expiring ? "amber" : "slate"} />
            <StatCard label="Warranty over" value={data.counts.expired} sub="all parts ended" tone="slate" />
            <StatCard label="Open claims" value={claimStatus === "open" ? openClaims : "—"} sub="open or with the supplier" tone={openClaims ? "rose" : "slate"} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              {(
                [
                  ["register", "Warranty register"],
                  ["claims", "Claims"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} id={`wr-tab-${k}`} onClick={() => setTab(k)} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", tab === k ? "bg-ink-900 text-white" : "text-slate-600")}>
                  {l}
                </button>
              ))}
            </div>
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input id="wr-search" className="h-9 pl-9" placeholder="Chassis, motor / battery no., customer, phone, invoice" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {tab === "register" ? (
              <select id="wr-filter" className="field h-9 w-auto" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
                <option value="active">Under warranty</option>
                <option value="expiring">Ending in 30 days</option>
                <option value="expired">Warranty over</option>
                <option value="void">Void (sale cancelled)</option>
                <option value="all">All live cards</option>
              </select>
            ) : (
              <select id="wc-filter" className="field h-9 w-auto" value={claimStatus} onChange={(e) => setClaimStatus(e.target.value)}>
                <option value="open">Open + with supplier</option>
                <option value="OPEN">Open</option>
                <option value="SENT_TO_SUPPLIER">With supplier</option>
                <option value="RESOLVED">Resolved</option>
                <option value="REJECTED">Rejected</option>
                <option value="">All</option>
              </select>
            )}
          </div>

          {tab === "register" &&
            (data.rows.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="No warranty cards here" description={query ? "Nothing matches the search." : "Cards are made automatically when a vehicle is sold to a customer."} />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm" id="warranty-table">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Sold</th>
                      <th className="px-3 py-2">Vehicle</th>
                      <th className="px-3 py-2">Customer</th>
                      <th className="px-3 py-2">Sold by</th>
                      <th className="px-3 py-2">Cover</th>
                      <th className="px-3 py-2">Claims</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((w: any) => (
                      <tr key={w._id} data-chassis={w.chassisNumber}>
                        <td className="whitespace-nowrap px-3 py-2">
                          {dt(w.startDay)}
                          <p className="font-mono text-[11px] text-slate-500">{w.saleCode}</p>
                        </td>
                        <td className="px-3 py-2">
                          <Link href={`/warranty/${w._id}`} className="font-mono text-xs font-semibold text-brand-700 hover:underline">
                            {w.chassisNumber}
                          </Link>
                          <p className="text-xs text-slate-500">{w.modelName}</p>
                        </td>
                        <td className="px-3 py-2">
                          <p className="font-medium">{w.customer?.name}</p>
                          <p className="text-xs text-slate-500">{w.customer?.phone}</p>
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">{w.seller?.type === "COMPANY" ? "Joykali EV" : w.seller?.name || w.seller?.type}</td>
                        <td className="px-3 py-2">
                          {w.status === "VOID" ? (
                            <Badge variant="destructive">Void</Badge>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {w.parts.map((p: any) => (
                                <span key={p.part} title={`${p.label} till ${p.untilDay}`} className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", p.covered ? (p.daysLeft <= 30 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700") : "bg-slate-100 text-slate-400 line-through")}>
                                  {p.label} {p.covered ? dt(p.untilDay) : ""}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">{w.openClaims ? <Badge variant="warning">{w.openClaims} open</Badge> : <span className="text-xs text-slate-400">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            ))}

          {tab === "claims" && (
            <Card>
              {!claims ? <Skeleton className="m-4 h-32" /> : <ClaimsTable rows={claims} canManage={!!data.canManage} onUpdate={setUpd} />}
            </Card>
          )}
        </>
      )}
      {upd && (
        <ClaimUpdateForm
          claim={upd}
          onClose={() => setUpd(null)}
          onSaved={(m) => {
            setUpd(null);
            setMsg(m);
            load();
          }}
        />
      )}
    </div>
  );
}
