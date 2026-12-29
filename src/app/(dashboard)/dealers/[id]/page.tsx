"use client";
import { useSession } from "@/components/layout/session";
import { CreditPanel, LedgerCard } from "@/components/party";
import { DepositPanel, KycPanel } from "@/components/network";
import { RecruiterSelect, StaffSelect } from "@/components/recruiterSelect";
import { PartyEditButton } from "@/components/crud";
import { PortalLogins } from "@/components/partnerLogins";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { ArrowLeft, Store, Truck, ShoppingCart, MapPin, Phone, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatINR } from "@/lib/money";

export default function DealerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { can } = useSession();
  const { id } = use(params);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [recruiter, setRecruiter] = useState<string | null>(null);
  const [staffPick, setStaffPick] = useState<Record<string, string | undefined>>({});

  const load = React.useCallback(() => {
    fetch(`/api/dealers/${id}`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success) setData(res.data);
        setLoading(false);
      });
  }, [id]);
  useEffect(load, [load]);

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading dealer profile...</div>;
  }

  if (!data?.dealer) {
    return <div className="p-6 text-red-600">Dealer not found.</div>;
  }

  const { dealer, allocatedVehicles = [], salesHistory = [] } = data;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/dealers">
          <Button variant="outline" size="icon">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </Link>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-slate-900">{dealer.name}</h1>
            <StatusBadge status={dealer.status} />
            {(can("sales.create") || can("parts.sell")) && (
              <Link href={`/sales/quotations?party=${dealer._id}&partyName=${encodeURIComponent(dealer.name)}`} id="dealer-quotations">
                <Button size="sm" variant="outline">Quotations</Button>
              </Link>
            )}
            {can("dealer.manage") && <PartyEditButton type="dealer" party={dealer} onSaved={load} onDeleted={() => (window.location.href = "/dealers")} />}
          </div>
          <p className="text-xs text-slate-500">
            Dealer Code: <span className="font-mono font-bold">{dealer.dealerCode}</span> • Owner:{" "}
            {dealer.ownerName}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 uppercase">Contact & Tax Info</CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1">
            <p className="flex items-center gap-1.5 text-slate-700">
              <Phone className="w-3.5 h-3.5 text-slate-400" /> {dealer.phone}
            </p>
            <p className="flex items-center gap-1.5 text-slate-700">
              <Mail className="w-3.5 h-3.5 text-slate-400" /> {dealer.email}
            </p>
            <p className="font-mono text-slate-600">GSTIN: {dealer.gstin}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 uppercase">Showroom Address</CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1">
            <p className="text-slate-700">{dealer.address}</p>
            <p className="font-semibold text-slate-800">
              {dealer.city}, {dealer.state}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 uppercase">Area Management</CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1">
            {(["assignedASM", "assignedFSE"] as const).map((field) => (
              <div key={field} className="pb-1">
                <p className="text-slate-500">{field === "assignedASM" ? "Area Sales Manager (ASM):" : "FSE who looks after this dealer:"}</p>
                {can("dealer.manage") ? (
                  <StaffSelect
                    id={field === "assignedASM" ? "dealer-asm" : "dealer-fse"}
                    role={field === "assignedASM" ? "ASM" : "FEC"}
                    className="field h-8 text-xs"
                    value={staffPick[field] ?? (dealer[field]?._id || "")}
                    onChange={async (v) => {
                      setStaffPick((s) => ({ ...s, [field]: v }));
                      const r = await fetch(`/api/dealers/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [field]: v || null }) });
                      const j = await r.json();
                      if (!r.ok || !j.success) {
                        alert(j.error || "Could not save");
                        setStaffPick((s) => ({ ...s, [field]: undefined }));
                      }
                    }}
                  />
                ) : (
                  <p className="font-bold text-slate-800">{dealer[field] ? `${dealer[field].name} (${dealer[field].employeeCode})` : "Unassigned"}</p>
                )}
              </div>
            ))}
            <p className="pt-2 text-slate-500">Appointed by (recruitment incentive):</p>
            {can("dealer.manage") ? (
              <RecruiterSelect
                id="dealer-recruiter"
                className="field h-8 text-xs"
                value={recruiter ?? (dealer.recruitedBy?._id || "")}
                onChange={async (v) => {
                  setRecruiter(v);
                  const r = await fetch(`/api/dealers/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recruitedBy: v || null }) });
                  const j = await r.json();
                  if (!r.ok || !j.success) {
                    alert(j.error || "Could not save");
                    setRecruiter(null);
                  }
                }}
              />
            ) : (
              <p className="font-bold text-slate-800">{dealer.recruitedBy ? `${dealer.recruitedBy.name} (${dealer.recruitedBy.employeeCode})` : "—"}</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Credit: consignment stock + open orders against an approved limit */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <CreditPanel partyType="dealer" partyId={String(dealer._id)} />
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Stock orders</CardTitle>
          </CardHeader>
          <CardContent>
            {(data.orders || []).length === 0 ? (
              <p className="text-sm text-slate-500">No stock orders yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.orders.map((o: any) => (
                  <li key={o._id}>
                    <Link href={`/orders/${o._id}`} className="flex items-center justify-between gap-3 py-2 hover:text-brand-700">
                      <span className="text-sm">
                        <span className="font-mono font-semibold">{o.orderCode}</span>
                        <span className="block text-xs text-slate-500">
                          {o.lines.reduce((s: number, l: any) => s + l.quantity, 0)} vehicles · {new Date(o.createdAt).toLocaleDateString("en-IN")}
                        </span>
                      </span>
                      <StatusBadge status={o.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <KycPanel partyType="DEALER" partyId={String(dealer._id)} canUpload={can("dealer.manage") || can("kyc.verify")} />
        <DepositPanel partyType="DEALER" partyId={String(dealer._id)} canRecord={can("ledger.manage") && !dealer.parentDistributor && !dealer.parentDealer} />
        {can("ledger.view") && !dealer.parentDistributor && !dealer.parentDealer && <LedgerCard partyType="dealer" partyId={String(dealer._id)} partyName={dealer.name} />}
        <PortalLogins type="dealer" partyId={String(dealer._id)} partyName={dealer.name} phone={dealer.phone} canManage={can("dealer.manage")} />
      </div>

      {/* Vehicles In Stock at Dealer */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm">
            Current Stock at Dealer ({allocatedVehicles.length} Units)
          </CardTitle>
          {can("order.create") && (
            <Link href={`/orders/new?partyType=DEALER&partyId=${dealer._id}`}>
              <Button size="sm" variant="outline">
                Order more stock
              </Button>
            </Link>
          )}
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Chassis Number</TableHead>
                <TableHead>Model & Variant</TableHead>
                <TableHead>Color</TableHead>
                <TableHead>Motor / Battery No</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {allocatedVehicles.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-6 text-slate-500">
                    No vehicles currently in stock at this dealer.
                  </TableCell>
                </TableRow>
              ) : (
                allocatedVehicles.map((v: any) => (
                  <TableRow key={v._id}>
                    <TableCell className="font-mono font-bold text-xs text-slate-900">
                      {v.chassisNumber}
                    </TableCell>
                    <TableCell className="text-xs">
                      {v.model?.name} ({v.model?.variant})
                    </TableCell>
                    <TableCell className="text-xs">{v.color}</TableCell>
                    <TableCell className="font-mono text-xs text-slate-500">
                      {v.motorNumber} / {v.batteryNumber}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link href={`/inventory/${v._id}`}>
                        <Button variant="ghost" size="sm">
                          Timeline
                        </Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Sales History through Dealer */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">
            Sales History Through Dealership ({salesHistory.length} Invoices)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice #</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Attributed FSE</TableHead>
                <TableHead className="text-right">Total Amount</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {salesHistory.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-6 text-slate-500">
                    No sales recorded through this dealership yet.
                  </TableCell>
                </TableRow>
              ) : (
                salesHistory.map((s: any) => (
                  <TableRow key={s._id}>
                    <TableCell className="font-mono font-bold text-xs text-brand-700">
                      <Link href={`/sales/${s._id}`} className="hover:underline">
                        {s.saleCode}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">
                      {new Date(s.saleDate).toLocaleDateString("en-IN")}
                    </TableCell>
                    <TableCell className="text-xs font-semibold">{s.customer?.name}</TableCell>
                    <TableCell className="text-xs">{s.soldBy?.name}</TableCell>
                    <TableCell className="text-right font-bold text-xs">
                      {formatINR(s.totalAmount)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={s.status} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

