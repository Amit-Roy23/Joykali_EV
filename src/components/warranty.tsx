"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, ShieldCheck, ShieldOff, Wrench } from "lucide-react";
import { Button, cn } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { useSession } from "@/components/layout/session";
import { api, dt, Notice, rupees } from "@/components/workflow";
import { today } from "@/components/payments";

export const PARTS: Array<[string, string]> = [
  ["VEHICLE", "Vehicle (frame, body, general)"],
  ["MOTOR", "Motor"],
  ["BATTERY", "Battery"],
  ["CHARGER", "Charger"],
  ["CONTROLLER", "Controller"],
];

export const CLAIM_STATUS: Record<string, { label: string; variant: "warning" | "info" | "success" | "destructive" }> = {
  OPEN: { label: "Open", variant: "warning" },
  SENT_TO_SUPPLIER: { label: "Sent to supplier", variant: "info" },
  RESOLVED: { label: "Resolved", variant: "success" },
  REJECTED: { label: "Rejected", variant: "destructive" },
};
export const RESOLUTION_LABEL: Record<string, string> = { REPAIRED: "Repaired", REPLACED: "Replaced", NO_FAULT_FOUND: "No fault found" };

export function ClaimBadge({ status }: { status: string }) {
  const s = CLAIM_STATUS[status] || { label: status, variant: "info" as const };
  return (
    <Badge variant={s.variant} dot>
      {s.label}
    </Badge>
  );
}

/** Part-by-part cover with end dates. */
export function WarrantyParts({ w }: { w: any }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-warranty-parts>
      {w.parts.map((p: any) => (
        <div key={p.part} className={cn("rounded-xl border px-3 py-2", p.covered && w.status === "ACTIVE" ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-slate-50")} data-part={p.part}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">{p.label}</p>
            {p.covered && w.status === "ACTIVE" ? <Badge variant="success">{p.daysLeft} days left</Badge> : <Badge variant="secondary">Ended</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            {p.months} months · till <b>{dt(p.untilDay)}</b>
          </p>
          {p.serial && <p className="font-mono text-[11px] text-slate-500">{p.serial}</p>}
          {p.replaced?.length > 0 && <p className="text-[11px] text-slate-500">Replaced: {p.replaced.map((r: any) => `${r.serial} (${r.claim})`).join(", ")}</p>}
        </div>
      ))}
      {!w.parts.length && <p className="text-sm text-slate-500">No warranty periods were set on this model.</p>}
    </div>
  );
}

/** Warranty card for a vehicle on the sale / vehicle page. */
export function VehicleWarrantyCard({ vehicleId }: { vehicleId: string }) {
  const { can } = useSession();
  const [w, setW] = useState<any>(undefined);
  useEffect(() => {
    if (!vehicleId || !(can("warranty.view") || can("warranty.manage"))) return;
    api<any>(`/api/warranty/vehicle/${vehicleId}`)
      .then((d) => setW(d.warranty))
      .catch(() => setW(null));
  }, [vehicleId, can]);
  if (w === undefined) return null;
  return (
    <Card id="warranty-card">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            {w?.covered ? <ShieldCheck className="h-4 w-4 text-emerald-600" /> : <ShieldOff className="h-4 w-4 text-slate-400" />} Warranty
          </CardTitle>
          <CardDescription>{w ? `From ${dt(w.startDay)}${w.kmLimit ? ` · up to ${w.kmLimit.toLocaleString("en-IN")} km` : ""}` : "No warranty card for this vehicle"}</CardDescription>
        </div>
        {w && (
          <Link href={`/warranty/${w._id}`}>
            <Button size="sm" variant="outline">
              <Wrench className="h-3.5 w-3.5" /> Claims
            </Button>
          </Link>
        )}
      </CardHeader>
      {w && (
        <CardContent>
          <WarrantyParts w={w} />
        </CardContent>
      )}
    </Card>
  );
}

/** Log a customer complaint against a warranty. */
export function ClaimForm({ open, onClose, onSaved, warranty }: { open: boolean; onClose: () => void; onSaved: (msg: string) => void; warranty: any }) {
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({ part: "BATTERY", complaint: "", reportedOn: today(), odometerKm: "" });
  }, [open]);
  if (!warranty) return null;
  const part = warranty.parts.find((p: any) => p.part === v.part);
  const reported = v.reportedOn ? new Date(`${v.reportedOn}T12:00:00+05:30`).getTime() : Date.now();
  const covered = part && new Date(part.until).getTime() >= reported && !(warranty.kmLimit > 0 && Number(v.odometerKm) > warranty.kmLimit);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const c = await api<any>("/api/warranty/claims", { method: "POST", json: { warrantyId: warranty._id, ...v } });
      onSaved(`Claim ${c.code} logged — ${c.coverNote}`);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen={open} onClose={onClose} title="Log a warranty claim" description={`${warranty.chassisNumber} · ${warranty.customer?.name}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wc-part">Part with the problem</Label>
          <select id="wc-part" className="field" value={v.part || ""} onChange={(e) => setV({ ...v, part: e.target.value })}>
            {PARTS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-date">Reported on</Label>
          <Input id="wc-date" type="date" max={today()} value={v.reportedOn || ""} onChange={(e) => setV({ ...v, reportedOn: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-km">Odometer (km){warranty.kmLimit ? " *" : ""}</Label>
          <Input id="wc-km" inputMode="numeric" value={v.odometerKm || ""} onChange={(e) => setV({ ...v, odometerKm: e.target.value.replace(/[^\d]/g, "") })} />
        </div>
        <div className="flex items-end">
          <p className={cn("w-full rounded-lg px-3 py-2 text-xs font-semibold", covered ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")} id="wc-cover">
            {part ? (covered ? `Under warranty till ${dt(part.untilDay)}` : `Not covered (${warranty.kmLimit > 0 && Number(v.odometerKm) > warranty.kmLimit ? "over km limit" : `ended ${dt(part.untilDay)}`}) — chargeable`) : "No warranty on this part — chargeable"}
          </p>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="wc-complaint">Problem</Label>
          <textarea id="wc-complaint" className="field min-h-[80px]" placeholder="What the customer reports, e.g. battery drains in 20 km" value={v.complaint || ""} onChange={(e) => setV({ ...v, complaint: e.target.value })} />
        </div>
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="wc-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Log claim
        </Button>
      </div>
    </Modal>
  );
}

/** Service desk: send to supplier, resolve or reject a claim. */
export function ClaimUpdateForm({ claim, onClose, onSaved }: { claim: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const [v, setV] = useState<any>({});
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!claim) return;
    setErr(null);
    setV({ status: claim.status === "OPEN" ? "SENT_TO_SUPPLIER" : "RESOLVED", resolution: "REPAIRED", note: "", newSerial: "", supplierId: claim.supplier?._id || "", supplierClaimRef: claim.supplierClaimRef || "", chargeRupees: "" });
    api<any[]>("/api/suppliers").then(setSuppliers).catch(() => {});
  }, [claim]);
  if (!claim) return null;
  const serialPart = ["MOTOR", "BATTERY", "CHARGER"].includes(claim.part);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const c = await api<any>(`/api/warranty/claims/${claim._id}`, { method: "PATCH", json: v });
      onSaved(`Claim ${c.code}: ${CLAIM_STATUS[c.status]?.label.toLowerCase()}`);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const options = claim.status === "OPEN" ? ["SENT_TO_SUPPLIER", "RESOLVED", "REJECTED"] : ["RESOLVED", "REJECTED"];
  return (
    <Modal isOpen onClose={onClose} title={`Update claim ${claim.code}`} description={`${claim.partLabel} · ${claim.chassisNumber} · ${claim.underWarranty ? "under warranty" : "not under warranty"}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="wu-status">New status</Label>
          <select id="wu-status" className="field" value={v.status || ""} onChange={(e) => setV({ ...v, status: e.target.value })}>
            {options.map((o) => (
              <option key={o} value={o}>
                {CLAIM_STATUS[o].label}
              </option>
            ))}
          </select>
        </div>
        {v.status === "SENT_TO_SUPPLIER" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="wu-supplier">Supplier</Label>
              <select id="wu-supplier" className="field" value={v.supplierId || ""} onChange={(e) => setV({ ...v, supplierId: e.target.value })}>
                <option value="">— choose —</option>
                {suppliers.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wu-sref">Supplier's claim / docket no.</Label>
              <Input id="wu-sref" value={v.supplierClaimRef || ""} onChange={(e) => setV({ ...v, supplierClaimRef: e.target.value })} />
            </div>
          </>
        )}
        {v.status === "RESOLVED" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="wu-res">How it was resolved</Label>
              <select id="wu-res" className="field" value={v.resolution || ""} onChange={(e) => setV({ ...v, resolution: e.target.value })}>
                {Object.entries(RESOLUTION_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wu-charge">Charged to customer (₹)</Label>
              <Input id="wu-charge" inputMode="decimal" placeholder={claim.underWarranty ? "0 — under warranty" : "0"} value={v.chargeRupees || ""} onChange={(e) => setV({ ...v, chargeRupees: e.target.value })} />
            </div>
            {v.resolution === "REPLACED" && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="wu-serial">New {claim.partLabel.toLowerCase()} number{serialPart ? " *" : ""}</Label>
                <Input id="wu-serial" value={v.newSerial || ""} onChange={(e) => setV({ ...v, newSerial: e.target.value.toUpperCase() })} placeholder={claim.oldSerial ? `old: ${claim.oldSerial}` : ""} />
                <p className="text-[11px] text-slate-500">The vehicle record and warranty card get the new number. The warranty end date stays the same.</p>
              </div>
            )}
          </>
        )}
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="wu-note">Note{v.status === "REJECTED" ? " (why rejected) *" : ""}</Label>
          <textarea id="wu-note" className="field min-h-[64px]" value={v.note || ""} onChange={(e) => setV({ ...v, note: e.target.value })} />
        </div>
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="wu-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </Button>
      </div>
    </Modal>
  );
}

/** Claims table (register tab and warranty page). */
export function ClaimsTable({ rows, canManage, onUpdate, showVehicle = true }: { rows: any[]; canManage: boolean; onUpdate: (c: any) => void; showVehicle?: boolean }) {
  if (!rows.length) return <p className="px-4 py-8 text-center text-sm text-slate-500">No claims.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm" id="claims-table">
        <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
          <tr>
            <th className="px-3 py-2">Reported</th>
            <th className="px-3 py-2">Claim</th>
            {showVehicle && <th className="px-3 py-2">Vehicle · customer</th>}
            <th className="px-3 py-2">Part · problem</th>
            <th className="px-3 py-2">Cover</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((c) => (
            <tr key={c._id} data-claim={c.code}>
              <td className="whitespace-nowrap px-3 py-2">{dt(c.reportedDay)}</td>
              <td className="px-3 py-2 font-mono text-xs font-semibold">{c.code}</td>
              {showVehicle && (
                <td className="px-3 py-2">
                  <Link href={`/warranty/${c.warranty}`} className="font-mono text-xs font-semibold text-brand-700 hover:underline">
                    {c.chassisNumber}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {c.customerName} {c.customerPhone}
                  </p>
                </td>
              )}
              <td className="px-3 py-2">
                <p className="font-medium">{c.partLabel}</p>
                <p className="max-w-xs truncate text-xs text-slate-500">{c.complaint}</p>
              </td>
              <td className="px-3 py-2 text-xs">{c.underWarranty ? <Badge variant="success">Covered</Badge> : <Badge variant="warning">Chargeable</Badge>}</td>
              <td className="px-3 py-2">
                <ClaimBadge status={c.status} />
                {c.resolution && <p className="text-[11px] text-slate-500">{RESOLUTION_LABEL[c.resolution]}{c.newSerial ? ` → ${c.newSerial}` : ""}{c.charge ? ` · ${rupees(c.charge)}` : ""}</p>}
                {c.supplier?.name && <p className="text-[11px] text-slate-500">{c.supplier.name}{c.supplierClaimRef ? ` · ${c.supplierClaimRef}` : ""}</p>}
              </td>
              <td className="px-3 py-2 text-right">
                {canManage && ["OPEN", "SENT_TO_SUPPLIER"].includes(c.status) && (
                  <Button size="sm" variant="outline" onClick={() => onUpdate(c)} data-update-claim={c.code}>
                    Update
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
