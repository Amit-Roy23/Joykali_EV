"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bike, ClipboardCheck, Loader2, PackagePlus, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useSession } from "@/components/layout/session";
import { api, dt, Notice, rupees } from "@/components/workflow";

type Tab = "count" | "opening-items" | "opening-vehicles" | "vehicle" | "register";
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const sel = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm";
const serialsOf = (s: string) => s.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);

/**
 * Stock adjustment and opening stock:
 *  - physical count of parts / accessories (system quantity corrected to the count),
 *  - opening stock of items and of vehicles (stock held before the software, with its cost),
 *  - vehicle missing / written off, and found again,
 *  - the register of every adjustment.
 */
export default function StockAdjustPage() {
  const { can } = useSession();
  const canAct = can("inventory.manage") || can("warehouse.transfer");
  const [tab, setTab] = useState<Tab>(canAct ? "count" : "register");
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api<any>("/api/warehouses?simple=1").then((d) => setWarehouses(d.warehouses || [])).catch(() => {});
  }, []);

  const tabs: Array<[Tab, string, any]> = [
    ...(canAct
      ? ([
          ["count", "Stock count (parts)", ClipboardCheck],
          ["opening-items", "Opening stock — parts", PackagePlus],
          ["opening-vehicles", "Opening stock — vehicles", Bike],
          ["vehicle", "Vehicle missing / found", TriangleAlert],
        ] as Array<[Tab, string, any]>)
      : []),
    ["register", "Adjustment register", ClipboardCheck],
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Stock"
        title="Stock Adjustment & Opening Stock"
        description="Correct stock to a physical count, enter stock you already had before using the software (with its cost), and record a vehicle that is missing or found. Every change gets a JKSA number and is kept in the register and audit log."
      />
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {tabs.map(([k, l, I]) => (
          <button
            key={k}
            id={`tab-${k}`}
            onClick={() => (setTab(k), setMsg(null))}
            className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold", tab === k ? "bg-white text-brand-700 shadow-sm" : "text-slate-500")}
          >
            <I className="h-4 w-4" /> {l}
          </button>
        ))}
      </div>
      {msg && (
        <Notice tone="success" className="mb-4">
          {msg}
        </Notice>
      )}
      {tab === "count" && <CountTab warehouses={warehouses} onDone={setMsg} />}
      {tab === "opening-items" && <OpeningItemsTab warehouses={warehouses} onDone={setMsg} />}
      {tab === "opening-vehicles" && <OpeningVehiclesTab warehouses={warehouses} onDone={setMsg} />}
      {tab === "vehicle" && <VehicleTab warehouses={warehouses} onDone={setMsg} />}
      {tab === "register" && <RegisterTab canAct={canAct} />}
    </div>
  );
}

function WarehousePick({ warehouses, value, onChange }: { warehouses: any[]; value: string; onChange: (v: string) => void }) {
  return (
    <select id="adj-warehouse" className={sel} value={value} onChange={(e) => onChange(e.target.value)}>
      {warehouses.map((w) => (
        <option key={w._id} value={w._id}>
          {w.name}
          {w.isMain ? " (main)" : ""}
        </option>
      ))}
    </select>
  );
}

/* ---------------- Physical count ---------------- */

function CountTab({ warehouses, onDone }: { warehouses: any[]; onDone: (m: string) => void }) {
  const [wh, setWh] = useState("");
  const [condition, setCondition] = useState<"GOOD" | "DEFECTIVE">("GOOD");
  const [rows, setRows] = useState<any[] | null>(null);
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [serials, setSerials] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!wh && warehouses.length) setWh(warehouses[0]._id);
  }, [warehouses, wh]);
  const load = useCallback(() => {
    if (!wh) return;
    setRows(null);
    api<any[]>(`/api/stock-adjust?sheet=${wh}&condition=${condition}`)
      .then((r) => {
        setRows(r);
        setCounted({});
        setSerials({});
      })
      .catch((e) => setErr(e.message));
  }, [wh, condition]);
  useEffect(load, [load]);

  const changed = (rows || []).filter((r) => counted[r._id] !== undefined && counted[r._id] !== "" && Number(counted[r._id]) !== r.system);
  const shown = (rows || []).filter((r) => !q.trim() || `${r.name} ${r.partNo || ""} ${r.code}`.toLowerCase().includes(q.trim().toLowerCase()));

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>("/api/stock-adjust", {
        method: "POST",
        json: { action: "count", warehouseId: wh, condition, date, notes, lines: changed.map((c) => ({ itemId: c._id, counted: Number(counted[c._id]), serials: serialsOf(serials[c._id] || "") })) },
      });
      onDone(r.reference ? `Stock corrected — ${r.reference}: ${r.changes.map((c: any) => `${c.item} ${c.diff > 0 ? "+" : ""}${c.diff}`).join(", ")}` : r.message);
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="space-y-1.5">
          <Label>Warehouse</Label>
          <WarehousePick warehouses={warehouses} value={wh} onChange={setWh} />
        </div>
        <div className="space-y-1.5">
          <Label>Stock</Label>
          <select className={sel} value={condition} onChange={(e) => setCondition(e.target.value as any)}>
            <option value="GOOD">Good stock</option>
            <option value="DEFECTIVE">Defective stock</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Count date</Label>
          <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Find item</Label>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or part no." />
        </div>
      </div>
      <p className="text-xs text-slate-500">Type the quantity you actually counted. Only items whose count differs from the system are adjusted: more → “found in stock count”, less → “shortage in stock count”. Leave a row empty to skip it.</p>
      {!rows ? (
        <Skeleton className="h-40" />
      ) : !rows.length ? (
        <EmptyState icon={PackagePlus} title="No items yet" description="Add parts and accessories under Parts & Accessories Stock first." />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">In system</TableHead>
                <TableHead className="w-28">Counted</TableHead>
                <TableHead className="text-right">Difference</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => {
                const c = counted[r._id];
                const diff = c === undefined || c === "" ? 0 : Number(c) - r.system;
                return (
                  <TableRow key={r._id}>
                    <TableCell>
                      <p className="font-medium">{r.name}</p>
                      <p className="text-xs text-slate-500">
                        {r.code}
                        {r.partNo ? ` · ${r.partNo}` : ""} · {r.unit}
                      </p>
                      {r.serialTracked && diff !== 0 && (
                        <Input
                          className="mt-1 h-8 text-xs"
                          placeholder={diff > 0 ? `Serial numbers of the ${diff} extra unit(s)` : `Serial numbers of the ${-diff} missing unit(s)`}
                          value={serials[r._id] || ""}
                          onChange={(e) => setSerials({ ...serials, [r._id]: e.target.value })}
                        />
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular">{r.system}</TableCell>
                    <TableCell>
                      <Input inputMode="numeric" className="h-9" value={c ?? ""} onChange={(e) => setCounted({ ...counted, [r._id]: e.target.value.replace(/\D/g, "") })} />
                    </TableCell>
                    <TableCell className={cn("text-right font-semibold tabular", diff > 0 ? "text-emerald-700" : diff < 0 ? "text-rose-700" : "text-slate-300")}>{diff > 0 ? `+${diff}` : diff || "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="space-y-1.5">
        <Label>Note</Label>
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Quarterly stock count by store keeper" />
      </div>
      {err && <Notice>{err}</Notice>}
      <div className="flex items-center justify-end gap-3">
        <span className="text-sm text-slate-500">{changed.length} item(s) to adjust</span>
        <Button id="count-save" disabled={busy || !changed.length} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Adjust stock
        </Button>
      </div>
    </Card>
  );
}

/* ---------------- Opening stock: items ---------------- */

function OpeningItemsTab({ warehouses, onDone }: { warehouses: any[]; onDone: (m: string) => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [wh, setWh] = useState("");
  const [date, setDate] = useState(today());
  const [lines, setLines] = useState<Array<{ itemId: string; qty: string; cost: string; serials: string }>>([{ itemId: "", qty: "", cost: "", serials: "" }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<any[]>("/api/items?active=1").then(setItems).catch(() => {});
  }, []);
  useEffect(() => {
    if (!wh && warehouses.length) setWh(warehouses[0]._id);
  }, [warehouses, wh]);
  const byId = useMemo(() => new Map(items.map((i) => [String(i._id), i])), [items]);
  const set = (i: number, patch: any) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0);

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>("/api/stock-adjust", {
        method: "POST",
        json: { action: "opening-items", warehouseId: wh, date, lines: lines.filter((l) => l.itemId && Number(l.qty) > 0).map((l) => ({ itemId: l.itemId, qty: Number(l.qty), costRupees: l.cost, serials: serialsOf(l.serials) })) },
      });
      onDone(`Opening stock entered — ${r.reference}: ${r.lines} item line(s), value ${rupees(r.value)}`);
      setLines([{ itemId: "", qty: "", cost: "", serials: "" }]);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <p className="text-sm text-slate-600">Parts, accessories, batteries and chargers you already had on the start date. The cost (per unit, without GST) is used for stock value; leave it empty to use the item&apos;s purchase rate.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Warehouse</Label>
          <WarehousePick warehouses={warehouses} value={wh} onChange={setWh} />
        </div>
        <div className="space-y-1.5">
          <Label>Stock as on</Label>
          <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div className="space-y-2">
        {lines.map((l, i) => {
          const it = byId.get(l.itemId);
          return (
            <div key={i} className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[minmax(0,2fr)_100px_140px_auto]">
              <select className={sel} value={l.itemId} onChange={(e) => set(i, { itemId: e.target.value, cost: l.cost || String((byId.get(e.target.value)?.purchasePrice || 0) / 100 || "") })}>
                <option value="">Choose item…</option>
                {items.map((x) => (
                  <option key={x._id} value={x._id}>
                    {x.name}
                    {x.partNo ? ` (${x.partNo})` : ""}
                  </option>
                ))}
              </select>
              <Input inputMode="numeric" placeholder="Qty" value={l.qty} onChange={(e) => set(i, { qty: e.target.value.replace(/\D/g, "") })} />
              <Input inputMode="decimal" placeholder="Cost ₹ / unit" value={l.cost} onChange={(e) => set(i, { cost: e.target.value.replace(/[^\d.]/g, "") })} />
              <Button variant="outline" size="sm" className="h-10" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [{ itemId: "", qty: "", cost: "", serials: "" }])} aria-label="Remove line">
                <Trash2 className="h-4 w-4" />
              </Button>
              {it?.serialTracked && (
                <Input className="sm:col-span-4" placeholder={`Serial numbers (${l.qty || 0}), separated by space or comma`} value={l.serials} onChange={(e) => set(i, { serials: e.target.value })} />
              )}
            </div>
          );
        })}
        <Button variant="outline" size="sm" onClick={() => setLines([...lines, { itemId: "", qty: "", cost: "", serials: "" }])}>
          <Plus className="h-4 w-4" /> Add item
        </Button>
      </div>
      {err && <Notice>{err}</Notice>}
      <div className="flex items-center justify-end gap-3">
        <span className="text-sm text-slate-500">Value ₹{total.toLocaleString("en-IN")}</span>
        <Button id="opening-items-save" disabled={busy || !lines.some((l) => l.itemId && Number(l.qty) > 0)} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save opening stock
        </Button>
      </div>
    </Card>
  );
}

/* ---------------- Opening stock: vehicles ---------------- */

const blankVehicle = () => ({ chassisNumber: "", motorNumber: "", batteryNumber: "", chargerNumber: "", color: "" });

function OpeningVehiclesTab({ warehouses, onDone }: { warehouses: any[]; onDone: (m: string) => void }) {
  const [models, setModels] = useState<any[]>([]);
  const [wh, setWh] = useState("");
  const [modelId, setModelId] = useState("");
  const [cost, setCost] = useState("");
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState([blankVehicle()]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<any[]>("/api/vehicles/models?activeOnly=true").then(setModels).catch(() => {});
  }, []);
  useEffect(() => {
    if (!wh && warehouses.length) setWh(warehouses[0]._id);
  }, [warehouses, wh]);
  const pickModel = (id: string) => {
    setModelId(id);
    const m = models.find((x) => x._id === id);
    if (m && !cost) setCost(String((m.purchasePrice || 0) / 100 || ""));
  };
  const set = (i: number, k: string, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: k === "color" ? v : v.toUpperCase() } : r)));
  // numbers are optional: a row counts once anything (even just the colour) is typed in it
  const filled = rows.filter((r) => r.chassisNumber.trim() || r.motorNumber.trim() || r.batteryNumber.trim() || r.color.trim());

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>("/api/stock-adjust", { method: "POST", json: { action: "opening-vehicles", warehouseId: wh, modelId, costRupees: cost, date, vehicles: filled } });
      onDone(`Opening stock entered — ${r.reference}: ${r.count} vehicle(s), value ${rupees(r.value)}`);
      setRows([blankVehicle()]);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <p className="text-sm text-slate-600">Vehicles already in the warehouse before using the software (no supplier invoice to enter). One model at a time. The cost per vehicle (without GST) is used for stock value and profit. Chassis, motor and battery numbers are optional — a vehicle without a chassis number gets a temporary tag (TBA-…) until you add it on the vehicle&apos;s page.</p>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="space-y-1.5">
          <Label>Warehouse</Label>
          <WarehousePick warehouses={warehouses} value={wh} onChange={setWh} />
        </div>
        <div className="space-y-1.5">
          <Label>Model</Label>
          <select id="ov-model" className={sel} value={modelId} onChange={(e) => pickModel(e.target.value)}>
            <option value="">Choose model…</option>
            {models.map((m) => (
              <option key={m._id} value={m._id}>
                {m.name} {m.variant}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Cost per vehicle ₹ (ex-GST)</Label>
          <Input id="ov-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, ""))} />
        </div>
        <div className="space-y-1.5">
          <Label>Stock as on</Label>
          <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
            <Input placeholder="Chassis no. (optional)" value={r.chassisNumber} onChange={(e) => set(i, "chassisNumber", e.target.value)} />
            <Input placeholder="Motor no. (optional)" value={r.motorNumber} onChange={(e) => set(i, "motorNumber", e.target.value)} />
            <Input placeholder="Battery no. (optional)" value={r.batteryNumber} onChange={(e) => set(i, "batteryNumber", e.target.value)} />
            <Input placeholder="Charger no. (optional)" value={r.chargerNumber} onChange={(e) => set(i, "chargerNumber", e.target.value)} />
            <Input placeholder="Colour" value={r.color} onChange={(e) => set(i, "color", e.target.value)} />
            <Button variant="outline" size="sm" className="h-10" onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [blankVehicle()])} aria-label="Remove row">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setRows([...rows, { ...blankVehicle(), color: rows[rows.length - 1]?.color || "" }])}>
          <Plus className="h-4 w-4" /> Add vehicle
        </Button>
      </div>
      {err && <Notice>{err}</Notice>}
      <div className="flex items-center justify-end gap-3">
        <span className="text-sm text-slate-500">
          {filled.length} vehicle(s) · ₹{((Number(cost) || 0) * filled.length).toLocaleString("en-IN")}
        </span>
        <Button id="opening-vehicles-save" disabled={busy || !modelId || !filled.length} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save opening stock
        </Button>
      </div>
    </Card>
  );
}

/* ---------------- Vehicle missing / found ---------------- */

function VehicleTab({ warehouses, onDone }: { warehouses: any[]; onDone: (m: string) => void }) {
  const [action, setAction] = useState<"MISSING" | "FOUND">("MISSING");
  const [chassis, setChassis] = useState("");
  const [reason, setReason] = useState("LOST");
  const [notes, setNotes] = useState("");
  const [wh, setWh] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!wh && warehouses.length) setWh(warehouses[0]._id);
  }, [warehouses, wh]);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>("/api/stock-adjust", { method: "POST", json: { action: "vehicle", change: action, chassisNumber: chassis, notes, ...(action === "MISSING" ? { reason } : { warehouseId: wh }) } });
      onDone(`${chassis.toUpperCase()} ${r.status === "MISSING" ? "marked missing / written off" : "back in stock"} — ${r.reference}`);
      setChassis("");
      setNotes("");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="max-w-2xl space-y-4 p-4 sm:p-5">
      <div className="inline-flex rounded-xl bg-slate-100 p-1">
        {(["MISSING", "FOUND"] as const).map((a) => (
          <button key={a} onClick={() => setAction(a)} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", action === a ? "bg-white shadow-sm" : "text-slate-500")}>
            {a === "MISSING" ? "Missing / write off" : "Found / back in stock"}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Chassis number</Label>
          <Input id="va-chassis" value={chassis} onChange={(e) => setChassis(e.target.value.toUpperCase())} />
        </div>
        {action === "MISSING" ? (
          <div className="space-y-1.5">
            <Label>Reason</Label>
            <select className={sel} value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="LOST">Lost / shortage in stock count</option>
              <option value="STOLEN">Stolen</option>
              <option value="DAMAGED">Damaged beyond repair (written off)</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label>Back into warehouse</Label>
            <WarehousePick warehouses={warehouses} value={wh} onChange={setWh} />
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <Label>Note {action === "MISSING" && reason === "OTHER" ? "*" : ""}</Label>
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. FIR no., who checked" />
      </div>
      <p className="text-xs text-slate-500">Only a vehicle that is free stock in a warehouse can be marked missing. A missing vehicle is not offered for sale or transfer until it is found.</p>
      {err && <Notice>{err}</Notice>}
      <div className="flex justify-end">
        <Button id="va-save" disabled={busy || chassis.trim().length < 5} onClick={save} variant={action === "MISSING" ? "destructive" : "default"}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {action === "MISSING" ? "Mark missing" : "Bring back to stock"}
        </Button>
      </div>
    </Card>
  );
}

/* ---------------- Register ---------------- */

function RegisterTab({ canAct }: { canAct: boolean }) {
  const [d, setD] = useState<any>(null);
  const [kind, setKind] = useState("");
  const [from, setFrom] = useState(new Date(Date.now() + 330 * 60000 - 90 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(today());
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setD(null);
    api<any>(`/api/stock-adjust?from=${from}&to=${to}${kind ? `&kind=${kind}` : ""}`).then(setD).catch((e) => setErr(e.message));
  }, [from, to, kind]);
  useEffect(load, [load]);
  const remove = async (id: string) => {
    if (!window.confirm("Remove this opening-stock vehicle? Use this only for a vehicle keyed by mistake.")) return;
    try {
      await api(`/api/stock-adjust/vehicle/${id}`, { method: "DELETE" });
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };
  return (
    <div className="space-y-4">
      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label>From</Label>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>To</Label>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Show</Label>
          <select className={sel} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">Parts and vehicles</option>
            <option value="ITEM">Parts & accessories</option>
            <option value="VEHICLE">Vehicles</option>
          </select>
        </div>
      </Card>
      {err && <Notice>{err}</Notice>}
      {!d ? (
        <Skeleton className="h-48" />
      ) : (
        <>
          {d.missing.length > 0 && (
            <Notice tone="warning">
              {d.missing.length} vehicle(s) marked missing: {d.missing.slice(0, 8).map((v: any) => `${v.chassisNumber} (${v.model})`).join(", ")}
              {d.missing.length > 8 ? " …" : ""}
            </Notice>
          )}
          {!d.rows.length ? (
            <EmptyState icon={ClipboardCheck} title="No adjustments in this period" description="Stock counts, opening stock and missing vehicles appear here." />
          ) : (
            <Card className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Ref.</TableHead>
                    <TableHead>Item / vehicle</TableHead>
                    <TableHead>Warehouse</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Value</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>By</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.rows.map((r: any, i: number) => (
                    <TableRow key={i}>
                      <TableCell className="whitespace-nowrap text-xs">{dt(r.at)}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs font-semibold">{r.reference}</TableCell>
                      <TableCell>
                        <Badge variant={r.kind === "VEHICLE" ? "volt" : "info"} className="mr-1">
                          {r.kind === "VEHICLE" ? "Vehicle" : "Part"}
                        </Badge>
                        {r.what}
                      </TableCell>
                      <TableCell className="text-xs">{r.warehouse}</TableCell>
                      <TableCell className={cn("text-right font-semibold tabular", r.qty > 0 ? "text-emerald-700" : "text-rose-700")}>{r.qty > 0 ? `+${r.qty}` : r.qty}</TableCell>
                      <TableCell className="text-right tabular text-xs">{r.value != null ? rupees(Math.abs(r.value)) : "—"}</TableCell>
                      <TableCell className="text-xs">
                        {r.reason}
                        {r.notes && r.notes !== r.reason && <span className="block text-slate-400">{r.notes}</span>}
                      </TableCell>
                      <TableCell className="text-xs">{r.by}</TableCell>
                      <TableCell>
                        {canAct && r.removable && (
                          <Button size="sm" variant="ghost" onClick={() => remove(r.vehicleId)} aria-label="Remove opening vehicle">
                            <Trash2 className="h-4 w-4 text-rose-600" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
