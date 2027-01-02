"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { api, Notice } from "@/components/workflow";
import { WarehousePicker } from "@/components/warehousePicker";

const NEW = "NEW";
const CATEGORIES: Array<[string, string]> = [
  ["2W", "2-Wheeler"],
  ["3W", "3-Wheeler"],
  ["E_RICKSHAW", "E-Rickshaw"],
  ["LOADER", "Loader"],
  ["4W", "4-Wheeler"],
];
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

function F({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`space-y-1 ${className || ""}`}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}

const blankModel = { name: "", variant: "Standard", category: "2W", batteryType: "", rangeKm: "", purchasePrice: "", sellingPrice: "", gstRate: "5", hsnCode: "870380" };
const blankVehicle = { chassisNumber: "", motorNumber: "", batteryNumber: "", chargerNumber: "", color: "" };

/**
 * From the sale form: put a vehicle that is not in the software yet into stock (and, if needed, its
 * model) so it can be billed at once. It is entered as stock already in hand (no supplier bill) at
 * the cost typed, in the chosen warehouse. The chassis number is required — the vehicle is being sold.
 */
export function QuickVehicleModal({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (vehicleId: string, msg: string) => void }) {
  const [models, setModels] = useState<any[]>([]);
  const [modelId, setModelId] = useState("");
  const [m, setM] = useState<any>(blankModel);
  const [v, setV] = useState<any>(blankVehicle);
  const [wh, setWh] = useState("");
  const [cost, setCost] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadModels = () =>
    api<any[]>("/api/vehicles/models?activeOnly=true")
      .then(setModels)
      .catch(() => {});
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setModelId("");
    setM(blankModel);
    setV(blankVehicle);
    setCost("");
    loadModels();
  }, [open]);

  const isNew = modelId === NEW;
  const chosen = models.find((x) => x._id === modelId);
  // the cost defaults to the model's purchase price
  useEffect(() => {
    if (chosen) setCost(chosen.purchasePrice ? String(chosen.purchasePrice / 100) : "");
  }, [chosen]);

  const check = () => {
    if (!modelId) return "Choose the model, or “New model”";
    if (isNew) {
      const bad = modelError(m);
      if (bad) return bad;
    }
    const c = v.chassisNumber.trim().toUpperCase();
    if (!c) return "Enter the chassis number — it is needed to sell the vehicle";
    if (!/^[A-Z0-9-]{5,25}$/.test(c) || /^TBA-/.test(c)) return "Chassis number: 5–25 letters / numbers";
    if (!(Number(cost) > 0)) return "Enter the cost of the vehicle (without GST) — it is used for stock value and profit";
    return null;
  };

  const save = async () => {
    const bad = check();
    setErr(bad);
    if (bad) return;
    setBusy(true);
    try {
      let id = modelId;
      let modelName = chosen ? `${chosen.name} ${chosen.variant || ""}`.trim() : "";
      if (isNew) {
        const created = await saveModel(m, Number(cost || 0));
        id = created._id;
        modelName = `${created.name} ${created.variant || ""}`.trim();
        // if the vehicle step fails, the model is kept: carry on with it
        await loadModels();
        setModelId(id);
      }
      const r = await api<any>("/api/stock-adjust", {
        method: "POST",
        json: {
          action: "opening-vehicles",
          warehouseId: wh || undefined,
          modelId: id,
          costRupees: Number(cost),
          date: today(),
          vehicles: [{ ...v, chassisNumber: v.chassisNumber.trim().toUpperCase() }],
        },
      });
      const vid = r.vehicleIds?.[0];
      if (!vid) throw new Error("The vehicle was not added");
      onAdded(vid, `${modelName} · ${v.chassisNumber.trim().toUpperCase()} added to stock (${r.reference})${isNew ? " with its new model" : ""} — picked for this invoice`);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const up = (k: string, val: string) => setV({ ...v, [k]: k === "color" ? val : val.toUpperCase() });
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="Add a vehicle to this invoice"
      description="For a vehicle not in the software yet. It is added to stock (as stock already in hand, no supplier bill) and picked for this sale. If it came on a supplier's invoice, enter that purchase instead."
      maxWidth="xl"
    >
      <div id="qv-modal" className="grid gap-3 sm:grid-cols-2">
        <F label="Model" className="sm:col-span-2">
          <select id="qv-model" className="field" value={modelId} onChange={(e) => setModelId(e.target.value)}>
            <option value="">— choose the model —</option>
            {models.map((x) => (
              <option key={x._id} value={x._id}>
                {x.name} {x.variant} · ₹{((x.sellingPrice || 0) / 100).toLocaleString("en-IN")}
              </option>
            ))}
            <option value={NEW}>➕ New model — not in the software yet</option>
          </select>
        </F>
        {isNew && <ModelFields m={m} setM={setM} />}
        <F label="Chassis number *">
          <Input id="qv-chassis" className="font-mono" value={v.chassisNumber} onChange={(e) => up("chassisNumber", e.target.value)} placeholder="needed to sell" />
        </F>
        <F label="Motor number">
          <Input id="qv-motor" className="font-mono" value={v.motorNumber} onChange={(e) => up("motorNumber", e.target.value)} placeholder="optional" />
        </F>
        <F label="Battery number">
          <Input id="qv-battery" className="font-mono" value={v.batteryNumber} onChange={(e) => up("batteryNumber", e.target.value)} placeholder="optional" />
        </F>
        <F label="Charger number">
          <Input id="qv-charger" className="font-mono" value={v.chargerNumber} onChange={(e) => up("chargerNumber", e.target.value)} placeholder="optional" />
        </F>
        <F label="Colour">
          <Input id="qv-color" value={v.color} onChange={(e) => up("color", e.target.value)} placeholder="optional" />
        </F>
        <F label="Cost of the vehicle, without GST (₹)">
          <Input id="qv-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, ""))} placeholder="for stock value and profit" />
        </F>
        <F label="Warehouse" className="sm:col-span-2">
          <WarehousePicker id="qv-wh" value={wh} onChange={setWh} />
        </F>
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" id="qv-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Add &amp; pick for this invoice
        </Button>
      </div>
    </Modal>
  );
}

/** The fields of a new vehicle model (used on the sale form and the purchase entry). */
export function ModelFields({ m, setM }: { m: any; setM: (m: any) => void }) {
  return (
      <div id="qv-new-model" className="grid gap-3 rounded-xl border border-brand-200 bg-brand-50/50 p-3 sm:col-span-2 sm:grid-cols-3">
        <F label="Model name" className="sm:col-span-2">
          <Input id="qv-m-name" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} placeholder="e.g. Joy Swift" />
        </F>
        <F label="Variant">
          <Input id="qv-m-variant" value={m.variant} onChange={(e) => setM({ ...m, variant: e.target.value })} />
        </F>
        <F label="Type">
          <select id="qv-m-cat" className="field" value={m.category} onChange={(e) => setM({ ...m, category: e.target.value })}>
            {CATEGORIES.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </F>
        <F label="Battery type">
          <Input id="qv-m-battery" value={m.batteryType} onChange={(e) => setM({ ...m, batteryType: e.target.value })} placeholder="60V 30Ah Lithium" />
        </F>
        <F label="Range (km)">
          <Input id="qv-m-range" inputMode="numeric" value={m.rangeKm} onChange={(e) => setM({ ...m, rangeKm: e.target.value.replace(/[^\d.]/g, "") })} />
        </F>
        <F label="Selling price, ex-GST (₹)">
          <Input id="qv-m-sell" inputMode="decimal" value={m.sellingPrice} onChange={(e) => setM({ ...m, sellingPrice: e.target.value.replace(/[^\d.]/g, "") })} />
        </F>
        <F label="GST %">
          <select id="qv-m-gst" className="field" value={m.gstRate} onChange={(e) => setM({ ...m, gstRate: e.target.value })}>
            {["5", "12", "18", "28", "0"].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </F>
        <F label="HSN code">
          <Input id="qv-m-hsn" value={m.hsnCode} onChange={(e) => setM({ ...m, hsnCode: e.target.value.replace(/\D/g, "") })} />
        </F>
        <p className="text-xs text-slate-600 sm:col-span-3">The model is saved in Models &amp; Pricing for later sales and purchases; add its warranty periods there.</p>
      </div>
  );
}

/** A new model's fields checked before saving; null when fine. */
export function modelError(m: any) {
  if (m.name.trim().length < 2) return "Enter the new model's name";
  if (!m.variant.trim()) return "Enter the variant (e.g. Standard)";
  if (m.batteryType.trim().length < 2) return "Enter the battery type (e.g. 60V 30Ah Lithium)";
  if (!(Number(m.rangeKm) > 0)) return "Enter the range in km";
  if (!(Number(m.sellingPrice) > 0)) return "Enter the selling price (ex-showroom, without GST)";
  return null;
}

/** Save a new model; prices in rupees. */
export async function saveModel(m: any, purchaseRupees?: number) {
  return api<any>("/api/vehicles/models", {
    method: "POST",
    json: {
      name: m.name.trim(),
      variant: m.variant.trim(),
      category: m.category,
      batteryType: m.batteryType.trim(),
      rangeKm: Number(m.rangeKm),
      purchasePrice: Number(m.purchasePrice || purchaseRupees || 0),
      sellingPrice: Number(m.sellingPrice),
      gstRate: Number(m.gstRate),
      hsnCode: m.hsnCode.trim() || "870380",
    },
  });
}

/** Add a vehicle model from another screen (e.g. the purchase entry) without leaving it. */
export function NewModelModal({ open, onClose, onSaved, purchaseRupees }: { open: boolean; onClose: () => void; onSaved: (model: any) => void; purchaseRupees?: string }) {
  // the caller remounts this (key) for each opening, so it starts with the line's rate at once
  const [m, setM] = useState<any>(() => ({ ...blankModel, purchasePrice: purchaseRupees || "" }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const bad = modelError(m);
    setErr(bad);
    if (bad) return;
    setBusy(true);
    try {
      const created = await saveModel(m);
      onSaved(created);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen={open} onClose={onClose} title="New vehicle model" description="Saved in Models & Pricing and chosen on this line. Add its warranty periods and partner prices there later." maxWidth="xl">
      <div id="nm-modal">
        <ModelFields m={m} setM={setM} />
        <div className="mt-3 max-w-xs space-y-1">
          <Label>Purchase rate, ex-GST (₹)</Label>
          <Input id="qv-m-buy" inputMode="decimal" value={m.purchasePrice} onChange={(e) => setM({ ...m, purchasePrice: e.target.value.replace(/[^\d.]/g, "") })} placeholder="this invoice's rate" />
        </div>
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" id="nm-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Add model
        </Button>
      </div>
    </Modal>
  );
}
