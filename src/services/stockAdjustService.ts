import mongoose from "mongoose";
import { JWTPayload } from "@/types";
import { Item, ItemMovement, ItemStock, StockCondition } from "@/models/Item";
import { Vehicle } from "@/models/Vehicle";
import { VehicleModel } from "@/models/VehicleModel";
import { StockMovement } from "@/models/StockMovement";
import { Warehouse } from "@/models/Warehouse";
import { withTransaction } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { rupeesToPaise } from "@/lib/money";
import { generateFyCode, tempChassisTag } from "@/lib/codeGenerator";
import { guardWarehouse, loadItem, moveStock } from "./itemService";
import { mainWarehouse } from "./warehouseService";

/**
 * Stock adjustment and opening stock.
 *  - Parts / accessories / batteries / chargers: physical count (system qty corrected to what was
 *    counted: the difference is posted as "found" or "shortage"), and opening stock with its cost.
 *  - Vehicles: opening stock without a supplier invoice (with a cost per unit for stock value),
 *    marking a vehicle missing / written off, and bringing a missing one back.
 * Every change has a JKSA reference, a reason, the person and time, and is in the audit log.
 */
export class AdjustError extends Error {
  status: number;
  constructor(m: string, status = 400) {
    super(m);
    this.status = status;
  }
}

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

function dateOf(d?: string) {
  const day = d && YMD.test(d) ? d : istToday();
  if (day > istToday()) throw new AdjustError("The date cannot be in the future");
  // noon on that day, but never later than now (an opening dated today is not in the future)
  return { day, at: new Date(Math.min(new Date(`${day}T12:00:00+05:30`).getTime(), Date.now())) };
}

function costPaise(v: any, label: string) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new AdjustError(`Enter a valid cost for ${label}`);
  return rupeesToPaise(n);
}

/* ------------------------------------------------------------------ */
/* Parts & accessories                                                 */
/* ------------------------------------------------------------------ */

export interface CountLine {
  itemId: string;
  counted: number;
  /** Serial-tracked items: the extra serials found (count up) or the serials missing (count down). */
  serials?: string[];
}

/** Physical stock count: set each item's quantity to what was counted. Returns what changed. */
export async function itemCount(user: JWTPayload, input: { warehouseId: string; condition?: StockCondition; date?: string; notes?: string; lines: CountLine[] }) {
  const w = await guardWarehouse(user, input.warehouseId);
  const condition: StockCondition = input.condition === "DEFECTIVE" ? "DEFECTIVE" : "GOOD";
  const { at } = dateOf(input.date);
  const lines = (input.lines || []).filter((l) => l && l.itemId && l.counted !== ("" as any) && l.counted != null);
  if (!lines.length) throw new AdjustError("Enter the counted quantity for at least one item");
  const seen = new Set<string>();
  for (const l of lines) {
    if (seen.has(String(l.itemId))) throw new AdjustError("An item is entered twice");
    seen.add(String(l.itemId));
    const c = Number(l.counted);
    if (!Number.isInteger(c) || c < 0 || c > 100000) throw new AdjustError("Counted quantity must be a whole number, 0 or more");
  }
  const reference = await generateFyCode("STOCK_ADJUST");
  const changes: Array<{ item: string; system: number; counted: number; diff: number }> = [];
  await withTransaction(async (session) => {
    for (const l of lines) {
      const item = await loadItem(l.itemId, session);
      const have: any = await ItemStock.findOne({ item: item._id, warehouse: w._id, condition }).session(session ?? null).lean();
      const system = have?.qty || 0;
      const diff = Number(l.counted) - system;
      if (!diff) continue;
      await moveStock(session, user, {
        item,
        warehouse: w._id,
        condition,
        qty: diff,
        serials: l.serials,
        type: diff > 0 ? "STOCK_IN" : "STOCK_OUT",
        reason: diff > 0 ? "Found in stock count" : "Lost / shortage in stock count",
        reference,
        notes: [`Stock count: system ${system}, counted ${l.counted}`, input.notes?.trim()].filter(Boolean).join(" · "),
        at,
        source: "FOUND",
        outStatus: "ISSUED", // can come back in if found later
      });
      changes.push({ item: `${item.name}${item.partNo ? ` (${item.partNo})` : ""}`, system, counted: Number(l.counted), diff });
    }
  });
  if (!changes.length) return { reference: null, changes, message: "Counts match the system — nothing to adjust" };
  await logAudit({ user, action: "UPDATE", resource: "STOCK", resourceId: reference, after: { reference, warehouse: w.name, condition, changes } });
  return { reference, changes };
}

export interface OpeningItemLine {
  itemId: string;
  qty: number;
  costRupees?: number | string;
  serials?: string[];
  condition?: StockCondition;
}

/** Opening stock of items in a warehouse (stock you already had before using the software). */
export async function openingItems(user: JWTPayload, input: { warehouseId: string; date?: string; lines: OpeningItemLine[] }) {
  const w = await guardWarehouse(user, input.warehouseId);
  const { day, at } = dateOf(input.date);
  const lines = (input.lines || []).filter((l) => l && l.itemId && Number(l.qty) > 0);
  if (!lines.length) throw new AdjustError("Add at least one item with a quantity");
  const reference = await generateFyCode("STOCK_ADJUST");
  let value = 0;
  await withTransaction(async (session) => {
    for (const l of lines) {
      const qty = Number(l.qty);
      if (!Number.isInteger(qty) || qty > 100000) throw new AdjustError("Quantity must be a whole number");
      const item = await loadItem(l.itemId, session);
      const unitCost = costPaise(l.costRupees, item.name) ?? item.purchasePrice ?? 0;
      value += unitCost * qty;
      await moveStock(session, user, {
        item,
        warehouse: w._id,
        condition: l.condition === "DEFECTIVE" ? "DEFECTIVE" : "GOOD",
        qty,
        serials: l.serials,
        type: "STOCK_IN",
        reason: "Opening stock",
        reference,
        notes: `Opening stock as on ${day}`,
        unitCost,
        at,
        source: "OPENING",
        // serial numbers are optional: units without one get TBA tags (the real number is typed when sold)
        allowUnrecorded: true,
      });
    }
  });
  await logAudit({ user, action: "CREATE", resource: "STOCK", resourceId: reference, after: { reference, opening: true, warehouse: w.name, lines: lines.length, value } });
  return { reference, lines: lines.length, value };
}

/* ------------------------------------------------------------------ */
/* Vehicles                                                            */
/* ------------------------------------------------------------------ */

export interface OpeningVehicle {
  chassisNumber: string;
  motorNumber: string;
  batteryNumber: string;
  chargerNumber?: string;
  color: string;
}

/** Vehicles already in a warehouse before the software (no supplier invoice to enter). */
export async function openingVehicles(user: JWTPayload, input: { warehouseId?: string; modelId: string; costRupees?: number | string; date?: string; vehicles: OpeningVehicle[] }) {
  const w = input.warehouseId ? await guardWarehouse(user, input.warehouseId) : await guardWarehouse(user, (await mainWarehouse())._id);
  if (!mongoose.isValidObjectId(input.modelId)) throw new AdjustError("Choose the model");
  const model: any = await VehicleModel.findById(input.modelId).lean();
  if (!model) throw new AdjustError("Model not found", 404);
  const { day, at } = dateOf(input.date);
  const cost = costPaise(input.costRupees, `${model.name}`) ?? model.purchasePrice ?? 0;
  if (!cost) throw new AdjustError("Enter the cost per vehicle (ex-GST) — it is used for stock value");
  const list = (input.vehicles || [])
    .map((v) => ({
      chassisNumber: String(v?.chassisNumber || "").trim().toUpperCase(),
      motorNumber: String(v?.motorNumber || "").trim().toUpperCase(),
      batteryNumber: String(v?.batteryNumber || "").trim().toUpperCase(),
      chargerNumber: String(v?.chargerNumber || "").trim().toUpperCase() || undefined,
      color: String(v?.color || "").trim(),
    }))
    // every row sent is one vehicle; all numbers are optional (no chassis = TBA tag until it is entered)
    .map((v) => ({ ...v, color: v.color || "Not stated" }));
  if (!list.length) throw new AdjustError("Add at least one vehicle");
  if (list.length > 500) throw new AdjustError("Up to 500 vehicles at a time");
  list.forEach((v, i) => {
    const n = `Row ${i + 1}`;
    if (!v.chassisNumber) return;
    if (/^TBA-/.test(v.chassisNumber)) throw new AdjustError(`${n}: leave the chassis blank instead of typing a TBA tag`);
    if (!/^[A-Z0-9-]{5,25}$/.test(v.chassisNumber)) throw new AdjustError(`${n}: chassis number must be 5–25 letters / numbers`);
  });
  const ch = list.map((v) => v.chassisNumber).filter(Boolean);
  const dup = ch.find((c, i) => ch.indexOf(c) !== i);
  if (dup) throw new AdjustError(`Chassis ${dup} is entered twice`);
  const exists: any = ch.length ? await Vehicle.findOne({ chassisNumber: { $in: ch } }).select("chassisNumber").lean() : null;
  if (exists) throw new AdjustError(`Chassis ${exists.chassisNumber} is already in the system`, 409);

  const reference = await generateFyCode("STOCK_ADJUST");
  const vehicleIds: string[] = [];
  await withTransaction(async (session) => {
    vehicleIds.length = 0; // a retried transaction starts again
    for (const v of list) {
      const [veh] = await Vehicle.create(
        [{ ...v, chassisNumber: v.chassisNumber || (await tempChassisTag(session)), model: model._id, status: "IN_STOCK", currentLocationType: "WAREHOUSE", warehouse: w._id, openingCost: cost, openingDate: day }],
        { session }
      );
      vehicleIds.push(String(veh._id));
      await StockMovement.create(
        [
          {
            vehicle: veh._id,
            movementType: "OPENING",
            fromLocation: "Opening stock",
            toLocation: `Warehouse: ${w.name}`,
            performedBy: oid(user.userId),
            reference,
            notes: `Opening stock as on ${day} · cost ₹${(cost / 100).toLocaleString("en-IN")}`,
            timestamp: at,
          },
        ],
        { session }
      );
    }
  });
  await logAudit({ user, action: "CREATE", resource: "STOCK", resourceId: reference, after: { reference, opening: true, model: `${model.name} ${model.variant || ""}`.trim(), warehouse: w.name, count: list.length, costEach: cost } });
  return { reference, count: list.length, value: cost * list.length, vehicleIds };
}

/** Remove an opening-stock vehicle keyed by mistake (only while it is untouched in the warehouse). */
export async function removeOpeningVehicle(user: JWTPayload, vehicleId: string) {
  if (!mongoose.isValidObjectId(vehicleId)) throw new AdjustError("Vehicle not found", 404);
  const v: any = await Vehicle.findById(vehicleId).lean();
  if (!v) throw new AdjustError("Vehicle not found", 404);
  if (v.purchase || v.openingCost == null) throw new AdjustError("Only a vehicle entered as opening stock can be removed here (a purchased one is removed with its purchase)", 409);
  await guardWarehouse(user, v.warehouse || (await mainWarehouse())._id);
  const moves = await StockMovement.countDocuments({ vehicle: v._id, movementType: { $ne: "OPENING" } });
  if (v.status !== "IN_STOCK" || v.currentLocationType !== "WAREHOUSE" || moves || v.sale || v.deliveryOrder) {
    throw new AdjustError(`${v.chassisNumber} has already moved or been sold — mark it missing instead`, 409);
  }
  await withTransaction(async (session) => {
    await StockMovement.deleteMany({ vehicle: v._id }, { session });
    await Vehicle.deleteOne({ _id: v._id, status: "IN_STOCK" }, { session });
  });
  await logAudit({ user, action: "DELETE", resource: "STOCK", resourceId: String(v._id), before: { chassis: v.chassisNumber, opening: true, cost: v.openingCost } });
  return { ok: true };
}

export const VEHICLE_ADJUST_REASONS = {
  LOST: "Lost / shortage in stock count",
  STOLEN: "Stolen",
  DAMAGED: "Damaged beyond repair (written off)",
  OTHER: "Other",
} as const;

/** Mark a warehouse vehicle missing / written off, or bring a missing vehicle back into stock. */
export async function adjustVehicle(user: JWTPayload, input: { chassisNumber?: string; vehicleId?: string; action: "MISSING" | "FOUND"; reason?: keyof typeof VEHICLE_ADJUST_REASONS; notes?: string; warehouseId?: string }) {
  const q = input.vehicleId && mongoose.isValidObjectId(input.vehicleId) ? { _id: oid(input.vehicleId) } : { chassisNumber: String(input.chassisNumber || "").trim().toUpperCase() };
  if (!("_id" in q) && !q.chassisNumber) throw new AdjustError("Enter the chassis number");
  const v: any = await Vehicle.findOne(q).lean();
  if (!v) throw new AdjustError("No vehicle with that chassis number", 404);
  const main = await mainWarehouse();
  const reference = await generateFyCode("STOCK_ADJUST");
  const notes = input.notes?.trim();
  if (input.action === "MISSING") {
    if (!input.reason || !(input.reason in VEHICLE_ADJUST_REASONS)) throw new AdjustError("Choose the reason");
    if (input.reason === "OTHER" && !notes) throw new AdjustError("Write a note for 'Other'");
    if (v.status !== "IN_STOCK" || v.currentLocationType !== "WAREHOUSE") throw new AdjustError(`${v.chassisNumber} is not free stock in a warehouse (it is ${String(v.status).toLowerCase().replace(/_/g, " ")})`, 409);
    const w = await guardWarehouse(user, v.warehouse || main._id);
    await withTransaction(async (session) => {
      const r = await Vehicle.updateOne({ _id: v._id, status: "IN_STOCK" }, { $set: { status: "MISSING" } }, { session });
      if (!r.modifiedCount) throw new AdjustError("The vehicle changed meanwhile — reload", 409);
      await StockMovement.create(
        [{ vehicle: v._id, movementType: "ADJUSTMENT", fromLocation: `Warehouse: ${w.name}`, toLocation: "Missing / written off", performedBy: oid(user.userId), reference, notes: [VEHICLE_ADJUST_REASONS[input.reason!], notes].filter(Boolean).join(" · "), timestamp: new Date() }],
        { session }
      );
    });
    await logAudit({ user, action: "UPDATE", resource: "STOCK", resourceId: String(v._id), before: { status: v.status }, after: { reference, status: "MISSING", chassis: v.chassisNumber, reason: input.reason, notes } });
    return { reference, status: "MISSING" };
  }
  if (input.action === "FOUND") {
    if (v.status !== "MISSING") throw new AdjustError(`${v.chassisNumber} is not marked missing`, 409);
    const w = await guardWarehouse(user, input.warehouseId || v.warehouse || main._id);
    await withTransaction(async (session) => {
      const r = await Vehicle.updateOne(
        { _id: v._id, status: "MISSING" },
        { $set: { status: "IN_STOCK", currentLocationType: "WAREHOUSE", warehouse: w._id, transfer: null, deliveryOrder: null, currentLocationDealer: null, currentLocationDistributor: null, currentLocationOutlet: null } },
        { session }
      );
      if (!r.modifiedCount) throw new AdjustError("The vehicle changed meanwhile — reload", 409);
      await StockMovement.create(
        [{ vehicle: v._id, movementType: "ADJUSTMENT", fromLocation: "Missing", toLocation: `Warehouse: ${w.name}`, performedBy: oid(user.userId), reference, notes: ["Found / back in stock", notes].filter(Boolean).join(" · "), timestamp: new Date() }],
        { session }
      );
    });
    await logAudit({ user, action: "UPDATE", resource: "STOCK", resourceId: String(v._id), before: { status: "MISSING" }, after: { reference, status: "IN_STOCK", chassis: v.chassisNumber, warehouse: w.name } });
    return { reference, status: "IN_STOCK" };
  }
  throw new AdjustError("Unknown action");
}

/* ------------------------------------------------------------------ */
/* Register                                                            */
/* ------------------------------------------------------------------ */

/** Every adjustment and opening entry (items and vehicles), newest first. */
export async function adjustmentRegister(q: { from?: string; to?: string; kind?: string }) {
  const from = q.from && YMD.test(q.from) ? new Date(`${q.from}T00:00:00+05:30`) : new Date(Date.now() - 90 * 86400000);
  // default: to the end of today (IST) — opening entries dated today are stamped at noon
  const todayIst = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const to = new Date(`${q.to && YMD.test(q.to) ? q.to : todayIst}T23:59:59.999+05:30`);
  const [moves, vmoves, missing] = await Promise.all([
    q.kind === "VEHICLE"
      ? []
      : ItemMovement.find({ type: { $in: ["STOCK_IN", "STOCK_OUT", "SCRAP", "RETURN_TO_SUPPLIER"] }, at: { $gte: from, $lte: to } })
          .populate("item", "name code partNo unit")
          .populate("warehouse", "name")
          .sort({ at: -1 })
          .limit(1000)
          .lean(),
    q.kind === "ITEM"
      ? []
      : StockMovement.find({ movementType: { $in: ["OPENING", "ADJUSTMENT"] }, timestamp: { $gte: from, $lte: to } })
          .populate({ path: "vehicle", select: "chassisNumber model status openingCost", populate: { path: "model", select: "name variant" } })
          .populate("performedBy", "name")
          .sort({ timestamp: -1 })
          .limit(1000)
          .lean(),
    Vehicle.find({ status: "MISSING" }).populate("model", "name variant").select("chassisNumber model warehouse updatedAt").sort({ updatedAt: -1 }).limit(500).lean(),
  ]);
  const rows = [
    ...(moves as any[]).map((m) => ({
      kind: "ITEM",
      at: m.at,
      reference: m.reference,
      what: `${m.item?.name || "Item"}${m.item?.partNo ? ` (${m.item.partNo})` : ""}`,
      warehouse: m.warehouse?.name || "",
      qty: m.qty,
      value: (m.unitCost || 0) * m.qty,
      reason: m.reason || m.type,
      notes: m.notes || "",
      by: m.byName || "",
    })),
    ...(vmoves as any[]).map((m) => ({
      kind: "VEHICLE",
      at: m.timestamp,
      reference: m.reference,
      vehicleId: m.vehicle?._id,
      what: `${m.vehicle?.chassisNumber || "Vehicle"} · ${m.vehicle?.model ? `${m.vehicle.model.name} ${m.vehicle.model.variant || ""}`.trim() : ""}`,
      warehouse: m.movementType === "OPENING" ? m.toLocation.replace(/^Warehouse: /, "") : m.fromLocation === "Missing" ? m.toLocation.replace(/^Warehouse: /, "") : m.fromLocation.replace(/^Warehouse: /, ""),
      qty: m.movementType === "OPENING" || m.fromLocation === "Missing" ? 1 : -1,
      value: m.movementType === "OPENING" ? m.vehicle?.openingCost || 0 : null,
      reason: m.movementType === "OPENING" ? "Opening stock" : m.notes?.split(" · ")[0] || "Adjustment",
      notes: m.notes || "",
      by: m.performedBy?.name || "",
      removable: m.movementType === "OPENING" && m.vehicle?.status === "IN_STOCK",
    })),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at));
  const warehouses = new Map((await Warehouse.find().select("name").lean()).map((w: any) => [String(w._id), w.name]));
  const main = await mainWarehouse();
  return {
    rows,
    missing: (missing as any[]).map((v) => ({ _id: v._id, chassisNumber: v.chassisNumber, model: v.model ? `${v.model.name} ${v.model.variant || ""}`.trim() : "", warehouse: warehouses.get(String(v.warehouse || main._id)) || "", since: v.updatedAt })),
  };
}

/** Items with their quantity in one warehouse (for the count sheet). */
export async function countSheet(warehouseId: string, condition: StockCondition = "GOOD") {
  if (!mongoose.isValidObjectId(warehouseId)) throw new AdjustError("Choose the warehouse");
  const [items, stock] = await Promise.all([
    Item.find({ isActive: true }).select("name code partNo category unit serialTracked purchasePrice").sort({ category: 1, name: 1 }).lean(),
    ItemStock.find({ warehouse: oid(warehouseId), condition }).select("item qty").lean(),
  ]);
  const qty = new Map((stock as any[]).map((s) => [String(s.item), s.qty]));
  return (items as any[]).map((i) => ({ ...i, system: qty.get(String(i._id)) || 0 }));
}
