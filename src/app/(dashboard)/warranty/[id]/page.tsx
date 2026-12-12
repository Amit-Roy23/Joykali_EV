"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataRow, PageHeader, Skeleton } from "@/components/ui/kit";
import { api, dt, Notice } from "@/components/workflow";
import { ClaimForm, ClaimsTable, ClaimUpdateForm, WarrantyParts } from "@/components/warranty";

/** One vehicle's warranty card: cover per part, the sale it came from, and its claims. */
export default function WarrantyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [claimOpen, setClaimOpen] = useState(false);
  const [upd, setUpd] = useState<any>(null);
  const load = useCallback(() => {
    api<any>(`/api/warranty/${id}`).then(setData).catch((e) => setErr(e.message));
  }, [id]);
  useEffect(load, [load]);
  if (err && !data) return <Notice>{err}</Notice>;
  if (!data) return <Skeleton className="h-96" />;
  const w = data.warranty;
  const saleHref = w.sale ? `/sales/${w.sale}` : null;
  return (
    <div className="animate-fade-up space-y-4">
      <Link href="/warranty" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Warranty register
      </Link>
      <PageHeader
        eyebrow="Warranty card"
        title={w.chassisNumber}
        description={`${w.modelName} · sold ${dt(w.startDay)} to ${w.customer?.name}`}
        actions={
          w.status === "ACTIVE" && (
            <Button id="log-claim" onClick={() => setClaimOpen(true)}>
              <Plus className="h-4 w-4" /> Log a claim
            </Button>
          )
        }
      />
      {msg && <Notice tone="success">{msg}</Notice>}
      {w.status === "VOID" && <Notice tone="warning">Void — {w.voidReason || "the sale was cancelled"}.</Notice>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Cover</CardTitle>
            <CardDescription>
              Starts on the sale date{w.kmLimit ? `, up to ${w.kmLimit.toLocaleString("en-IN")} km` : ""}. A replaced part keeps the same end date.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <WarrantyParts w={w} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sale</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <DataRow label="Invoice" value={saleHref ? <Link href={saleHref} className="font-mono text-brand-700 hover:underline">{w.saleCode}</Link> : <span className="font-mono">{w.saleCode}</span>} />
            <DataRow label="Sold by" value={w.seller?.type === "COMPANY" ? "Joykali EV" : `${w.seller?.name || ""} (${String(w.seller?.type || "").toLowerCase()})`} />
            <DataRow label="Customer" value={w.customer?.name} />
            <DataRow label="Phone" value={w.customer?.phone || "—"} />
            {w.customer?.address && <DataRow label="Address" value={w.customer.address} />}
            <DataRow label="Status" value={w.status === "ACTIVE" ? (w.covered ? <Badge variant="success">Under warranty</Badge> : <Badge variant="secondary">Warranty over</Badge>) : <Badge variant="destructive">Void</Badge>} />
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Claims</CardTitle>
          <CardDescription>Problems the customer reported, and what was done.</CardDescription>
        </CardHeader>
        <ClaimsTable rows={data.claims} canManage={!!data.canManage} onUpdate={setUpd} showVehicle={false} />
      </Card>
      <ClaimForm
        open={claimOpen}
        warranty={w}
        onClose={() => setClaimOpen(false)}
        onSaved={(m) => {
          setClaimOpen(false);
          setMsg(m);
          load();
        }}
      />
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
