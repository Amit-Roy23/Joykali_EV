import mongoose from "mongoose";
import { JWTPayload, isPartnerRole } from "@/types";
import { Warranty, WarrantyClaim, WARRANTY_PARTS, CLAIM_RESOLUTIONS, WarrantyPart, IWarrantyPart } from "@/models/Warranty";
import { Vehicle } from "@/models/Vehicle";
import { VehicleModel } from "@/models/VehicleModel";
import { User } from "@/models/User";
import { generateFyCode } from "@/lib/codeGenerator";
import { logAudit } from "@/lib/audit";
import { getTeamUserIds, hasPermission } from "@/lib/rbac";
import { partyScope, myParty } from "@/lib/partyAccess";
import { istDay, YMD } from "@/lib/accounting";
import { memo, forget } from "@/lib/memo";
import { notifyRoles, notifyUsers } from "./notificationService";

/**
 * Warranty on every vehicle sold to a customer.
 *
 * - The periods (vehicle, motor, battery, charger, controller, optional km limit) come from the
 *   vehicle model and are copied onto the warranty at the sale, so later changes to the model do
 *   not change cards already given.
 * - Cover starts on the sale date; a 12-month warranty from 1 Jan 2026 covers up to 31 Dec 2026.
 * - Cancelling the sale voids the warranty. A vehicle sold without its battery gets no battery cover.
 * - Claims are worked out against the part's date (and km) on the day the customer reports it. A
 *   replaced part keeps the original end date — replacement never restarts the warranty.
 */
export class WarrantyError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const PART_LABEL: Record<WarrantyPart, string> = {
  VEHICLE: "Vehicle",
  MOTOR: "Motor",
  BATTERY: "Battery",
  CHARGER: "Charger",
  CONTROLLER: "Controller",
};
export const DEFAULT_WARRANTY = { vehicleMonths: 12, motorMonths: 24, batteryMonths: 36, chargerMonths: 12, controllerMonths: 12, kmLimit: 0 };
const MONTH_KEY: Record<WarrantyPart, keyof typeof DEFAULT_WARRANTY> = {
  VEHICLE: "vehicleMonths",
  MOTOR: "motorMonths",
  BATTERY: "batteryMonths",
  CHARGER: "chargerMonths",
  CONTROLLER: "controllerMonths",
};
/** Vehicle fields holding a part's serial number. */
const SERIAL_FIELD: Partial<Record<WarrantyPart, "motorNumber" | "batteryNumber" | "chargerNumber">> = {
  MOTOR: "motorNumber",
  BATTERY: "batteryNumber",
  CHARGER: "chargerNumber",
};

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const DAY = 86400000;

/** Last covered moment: the day before the same date `months` later (or that month's last day), end of day IST. */
export function coverUntil(start: Date, months: number): Date {
  const [y, m, d] = istDay(start).split("-").map(Number);
  const total = m - 1 + months;
  const ty = y + Math.floor(total / 12);
  const tm = total % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  // the day before the same date; when that date does not exist (31 Jan + 1 month), the month's last day
  const end = d > last ? new Date(Date.UTC(ty, tm, last)) : new Date(Date.UTC(ty, tm, d) - DAY);
  return new Date(`${end.toISOString().slice(0, 10)}T23:59:59.999+05:30`);
}

/** Clean, bounded warranty settings for a vehicle model (from the model form). */
export function normaliseWarranty(input: any) {
  const out: any = {};
  for (const k of Object.keys(DEFAULT_WARRANTY) as Array<keyof typeof DEFAULT_WARRANTY>) {
    const raw = input?.[k];
    const n = raw === undefined || raw === "" || raw === null ? DEFAULT_WARRANTY[k] : Number(raw);
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) throw new WarrantyError(`Warranty ${k === "kmLimit" ? "km limit" : "months"} must be a whole number`);
    if (k !== "kmLimit" && n > 120) throw new WarrantyError("Warranty can be at most 120 months");
    out[k] = n;
  }
  return out as typeof DEFAULT_WARRANTY;
}

function buildParts(model: any, vehicle: any, start: Date, withoutBattery: boolean): IWarrantyPart[] {
  const w = { ...DEFAULT_WARRANTY, ...(model?.warranty || {}) };
  const parts: IWarrantyPart[] = [];
  for (const part of WARRANTY_PARTS) {
    if (part === "BATTERY" && withoutBattery) continue;
    const months = Number(w[MONTH_KEY[part]]) || 0;
    if (months <= 0) continue;
    const field = SERIAL_FIELD[part];
    parts.push({ part, months, until: coverUntil(start, months), serial: part === "VEHICLE" ? vehicle.chassisNumber : field ? vehicle[field] || undefined : undefined });
  }
  return parts;
}

/** Warranty for a company sale (inside the sale's transaction). */
export async function warrantyForSale(session: mongoose.ClientSession | null, sale: any, vehicle: any, sellerName?: string) {
  const model: any = await VehicleModel.findById(vehicle.model).select("name variant warranty").session(session).lean();
  if (!sellerName && sale.dealer) {
    const { Dealer } = await import("@/models/Dealer");
    sellerName = ((await Dealer.findById(sale.dealer).select("name").session(session).lean()) as any)?.name;
  } else if (!sellerName && sale.outlet) {
    const { Outlet } = await import("@/models/Outlet");
    sellerName = ((await Outlet.findById(sale.outlet).select("name").session(session).lean()) as any)?.name;
  }
  const seller = sale.dealer
    ? { type: "DEALER" as const, id: sale.dealer, name: sellerName || "" }
    : sale.outlet
      ? { type: "OUTLET" as const, id: sale.outlet, name: sellerName || "" }
      : { type: "COMPANY" as const, id: null, name: "Joykali EV" };
  const [doc] = await Warranty.create(
    [
      {
        vehicle: vehicle._id,
        chassisNumber: vehicle.chassisNumber,
        model: vehicle.model,
        modelName: model ? `${model.name}${model.variant ? ` (${model.variant})` : ""}` : "Vehicle",
        source: "COMPANY",
        sale: sale._id,
        saleCode: sale.saleCode,
        seller,
        soldBy: sale.soldBy || null,
        customer: { name: sale.customer?.name || "Customer", phone: sale.customer?.phone || "", address: sale.customer?.address },
        startDate: sale.saleDate,
        kmLimit: Number(model?.warranty?.kmLimit) || 0,
        parts: buildParts(model, vehicle, new Date(sale.saleDate), !!sale.withoutBattery),
      },
    ],
    { session: session ?? undefined }
  );
  return doc;
}

/** Warranties for a dealer / distributor's retail sale to a customer (inside its transaction). */
export async function warrantiesForPartnerSale(session: mongoose.ClientSession | null, ps: any) {
  if (ps.buyerKind !== "CUSTOMER") return [];
  const vehicles: any[] = await Vehicle.find({ _id: { $in: ps.lines.map((l: any) => l.vehicle) } }).session(session).lean();
  const models: any[] = await VehicleModel.find({ _id: { $in: vehicles.map((v) => v.model) } }).select("name variant warranty").session(session).lean();
  const docs = vehicles.map((v) => {
    const model = models.find((m) => String(m._id) === String(v.model));
    const line = ps.lines.find((l: any) => String(l.vehicle) === String(v._id));
    return {
      vehicle: v._id,
      chassisNumber: v.chassisNumber,
      model: v.model,
      modelName: line?.modelName || (model ? `${model.name}${model.variant ? ` (${model.variant})` : ""}` : "Vehicle"),
      source: "PARTNER",
      partnerSale: ps._id,
      saleCode: ps.invoiceNo || ps.saleCode,
      seller: { type: ps.sellerType, id: ps.seller, name: ps.sellerName || "" },
      soldBy: null,
      customer: { name: ps.customer?.name || ps.buyerName || "Customer", phone: ps.customer?.phone || "", address: ps.customer?.address },
      startDate: ps.saleDate,
      kmLimit: Number(model?.warranty?.kmLimit) || 0,
      parts: buildParts(model, v, new Date(ps.saleDate), !!v.batteryRemoved),
    };
  });
  if (!docs.length) return [];
  return Warranty.create(docs, { session: session ?? undefined, ordered: true } as any);
}

/** The sale was cancelled: its warranty no longer applies. */
export async function voidWarranty(session: mongoose.ClientSession | null, ref: { sale?: any; partnerSale?: any }, reason: string) {
  const f: any = { status: "ACTIVE" };
  if (ref.sale) f.sale = ref.sale;
  else if (ref.partnerSale) f.partnerSale = ref.partnerSale;
  else return;
  await Warranty.updateMany(f, { $set: { status: "VOID", voidReason: reason } }, { session: session ?? undefined });
}

/**
 * Sales made before warranty tracking (or loaded by the seed) get their warranty card on first
 * look. Runs at most every few minutes per server; each sale is covered once.
 */
export function syncWarranties() {
  return memo("warranty:sync", 5 * 60_000, async () => {
    const { Sale } = await import("@/models/Sale");
    const { PartnerSale } = await import("@/models/PartnerSale");
    const [doneSales, donePs] = await Promise.all([Warranty.distinct("sale", { sale: { $ne: null } }), Warranty.distinct("partnerSale", { partnerSale: { $ne: null } })]);
    const sales: any[] = await Sale.find({ status: { $ne: "CANCELLED" }, _id: { $nin: doneSales } }).limit(2000).lean();
    let made = 0;
    for (const s of sales) {
      const v: any = await Vehicle.findById(s.vehicle).lean();
      if (!v || String(v.sale || "") !== String(s._id)) continue;
      if (await Warranty.exists({ vehicle: v._id, status: "ACTIVE" })) continue;
      try {
        await warrantyForSale(null, s, v);
        made++;
      } catch {
        /* another server made it first */
      }
    }
    const pss: any[] = await PartnerSale.find({ buyerKind: "CUSTOMER", status: { $ne: "CANCELLED" }, _id: { $nin: donePs } }).limit(2000).lean();
    for (const ps of pss) {
      const live = await Warranty.distinct("vehicle", { vehicle: { $in: ps.lines.map((l: any) => l.vehicle) }, status: "ACTIVE" });
      if (live.length) continue;
      try {
        made += (await warrantiesForPartnerSale(null, ps)).length;
      } catch {
        /* ignore */
      }
    }
    return made;
  });
}

/** Which warranties a login may see. */
export async function warrantyScope(user: JWTPayload): Promise<Record<string, any>> {
  if (!(await hasPermission(user.role, "warranty.view")) && !(await hasPermission(user.role, "warranty.manage"))) return { _id: null };
  if (["ADMIN", "MANAGING_PARTNER", "BUSINESS_HEAD", "ACCOUNTANT"].includes(user.role)) return {};
  if (await hasPermission(user.role, "warranty.manage")) return {};
  if (await hasPermission(user.role, "sales.view.all")) return {};
  if (isPartnerRole(user.role)) {
    const me = await myParty(user);
    return me ? { "seller.id": me.id } : { _id: null };
  }
  const uid = oid(user.userId);
  if (user.role === "OUTLET") {
    const me: any = await User.findById(uid).select("outlet").lean();
    return me?.outlet ? { "seller.id": me.outlet } : { soldBy: uid };
  }
  const sellers = [uid];
  if (await hasPermission(user.role, "sales.view.team")) sellers.push(...(await getTeamUserIds(uid)));
  const scope = await partyScope(user);
  const parties = scope ? [...scope.DEALER, ...scope.DISTRIBUTOR] : [];
  const or: any[] = [{ soldBy: { $in: sellers } }];
  if (parties.length) or.push({ "seller.id": { $in: parties } });
  return { $or: or };
}

function escapeRx(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type WarrantyFilter = "all" | "active" | "expiring" | "expired" | "void";

/** Register: search by chassis, motor/battery number, customer name or phone, or sale number. */
export async function listWarranties(user: JWTPayload, q: { q?: string; filter?: WarrantyFilter; days?: number; limit?: number }) {
  await syncWarranties();
  const scope = await warrantyScope(user);
  const now = new Date();
  const and: any[] = [scope];
  const filter = q.filter || "active";
  if (filter === "void") and.push({ status: "VOID" });
  else {
    and.push({ status: "ACTIVE" });
    if (filter === "active") and.push({ parts: { $elemMatch: { until: { $gte: now } } } });
    if (filter === "expiring") {
      const days = Math.min(365, Math.max(1, Number(q.days) || 30));
      and.push({ parts: { $elemMatch: { until: { $gte: now, $lte: new Date(now.getTime() + days * DAY) } } } });
    }
    if (filter === "expired") and.push({ parts: { $not: { $elemMatch: { until: { $gte: now } } } } });
  }
  const text = String(q.q || "").trim();
  if (text) {
    const rx = new RegExp(escapeRx(text), "i");
    and.push({ $or: [{ chassisNumber: rx }, { "parts.serial": rx }, { "customer.name": rx }, { "customer.phone": rx }, { saleCode: rx }, { "seller.name": rx }] });
  }
  const limit = Math.min(500, Math.max(1, Number(q.limit) || 200));
  const rows: any[] = await Warranty.find({ $and: and }).sort({ startDate: -1 }).limit(limit).lean();
  const open = await WarrantyClaim.aggregate([
    { $match: { warranty: { $in: rows.map((r) => r._id) }, status: { $in: ["OPEN", "SENT_TO_SUPPLIER"] } } },
    { $group: { _id: "$warranty", n: { $sum: 1 } } },
  ]);
  const openBy = new Map(open.map((o: any) => [String(o._id), o.n]));
  // Counts for the tabs (same scope, no search).
  const base = { $and: [scope, { status: "ACTIVE" }] };
  const [active, expiring, expired] = await Promise.all([
    Warranty.countDocuments({ $and: [base, { parts: { $elemMatch: { until: { $gte: now } } } }] }),
    Warranty.countDocuments({ $and: [base, { parts: { $elemMatch: { until: { $gte: now, $lte: new Date(now.getTime() + 30 * DAY) } } } }] }),
    Warranty.countDocuments({ $and: [base, { parts: { $not: { $elemMatch: { until: { $gte: now } } } } }] }),
  ]);
  return { rows: rows.map((r) => decorate(r, now, openBy.get(String(r._id)) || 0)), counts: { active, expiring, expired } };
}

function decorate(w: any, now: Date, openClaims = 0) {
  const parts = (w.parts || []).map((p: any) => {
    const left = Math.ceil((new Date(p.until).getTime() - now.getTime()) / DAY);
    return { ...p, untilDay: istDay(p.until), covered: left >= 0, daysLeft: Math.max(0, left), label: PART_LABEL[p.part as WarrantyPart] };
  });
  const vehicle = parts.find((p: any) => p.part === "VEHICLE");
  return {
    ...w,
    startDay: istDay(w.startDate),
    parts,
    openClaims,
    covered: w.status === "ACTIVE" && parts.some((p: any) => p.covered),
    vehicleUntil: vehicle?.untilDay || null,
  };
}

async function loadInScope(user: JWTPayload, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new WarrantyError("Warranty not found", 404);
  const w: any = await Warranty.findOne({ $and: [{ _id: oid(id) }, await warrantyScope(user)] }).lean();
  if (!w) throw new WarrantyError("Warranty not found", 404);
  return w;
}

export async function getWarranty(user: JWTPayload, id: string) {
  const w = await loadInScope(user, id);
  const claims = await WarrantyClaim.find({ warranty: w._id }).sort({ reportedOn: -1, createdAt: -1 }).populate("supplier", "name").lean();
  return { warranty: decorate(w, new Date(), claims.filter((c: any) => ["OPEN", "SENT_TO_SUPPLIER"].includes(c.status)).length), claims: claims.map(claimView) };
}

/** The warranty card for a vehicle (sale page, vehicle page). */
export async function warrantyForVehicle(user: JWTPayload, vehicleId: string) {
  if (!mongoose.isValidObjectId(vehicleId)) return null;
  await syncWarranties();
  const w: any = await Warranty.findOne({ $and: [{ vehicle: oid(vehicleId), status: "ACTIVE" }, await warrantyScope(user)] }).lean();
  return w ? decorate(w, new Date()) : null;
}

function claimView(c: any) {
  return { ...c, reportedDay: istDay(c.reportedOn), partLabel: PART_LABEL[c.part as WarrantyPart] };
}

/** Is this part covered on that day (and within the km limit)? */
export function coverFor(w: any, part: WarrantyPart, reportedOn: Date, odometerKm?: number) {
  const p = (w.parts || []).find((x: any) => x.part === part);
  if (w.status !== "ACTIVE") return { covered: false, note: "Warranty void — the sale was cancelled" };
  if (!p) return { covered: false, note: part === "BATTERY" ? "No battery warranty on this vehicle (sold without battery or none given)" : `No ${PART_LABEL[part].toLowerCase()} warranty on this model` };
  if (new Date(p.until).getTime() < reportedOn.getTime()) return { covered: false, note: `${PART_LABEL[part]} warranty ended on ${istDay(p.until)}` };
  if (w.kmLimit > 0 && odometerKm != null && odometerKm > w.kmLimit) return { covered: false, note: `Over the ${w.kmLimit.toLocaleString("en-IN")} km warranty limit` };
  return { covered: true, note: `Under warranty till ${istDay(p.until)}` };
}

export interface ClaimInput {
  warrantyId: string;
  part: WarrantyPart;
  complaint: string;
  reportedOn?: string;
  odometerKm?: number | string;
}

/** Log a customer's complaint. Anyone who can see the warranty can log it (dealers included). */
export async function createClaim(user: JWTPayload, input: ClaimInput) {
  const w = await loadInScope(user, input.warrantyId);
  if (w.status !== "ACTIVE") throw new WarrantyError("This warranty is void — the sale was cancelled");
  if (!WARRANTY_PARTS.includes(input.part)) throw new WarrantyError("Choose the part with the problem");
  const complaint = String(input.complaint || "").trim();
  if (complaint.length < 5) throw new WarrantyError("Describe the problem (at least a few words)");
  const day = input.reportedOn || istDay(new Date());
  if (!YMD.test(day) || day > istDay(new Date())) throw new WarrantyError("Choose the date the customer reported it (not in the future)");
  if (day < istDay(w.startDate)) throw new WarrantyError(`The vehicle was sold on ${istDay(w.startDate)} — the complaint cannot be before that`);
  const reportedOn = new Date(`${day}T12:00:00+05:30`);
  let odometerKm: number | undefined;
  if (input.odometerKm !== undefined && input.odometerKm !== "" && input.odometerKm !== null) {
    odometerKm = Number(input.odometerKm);
    if (!Number.isFinite(odometerKm) || odometerKm < 0) throw new WarrantyError("Odometer reading must be a positive number");
  }
  if (w.kmLimit > 0 && odometerKm === undefined) throw new WarrantyError(`This warranty has a ${w.kmLimit} km limit — enter the odometer reading`);
  if (await WarrantyClaim.exists({ warranty: w._id, part: input.part, status: { $in: ["OPEN", "SENT_TO_SUPPLIER"] } })) {
    throw new WarrantyError(`There is already an open claim for the ${PART_LABEL[input.part].toLowerCase()} — update that one`, 409);
  }
  const cover = coverFor(w, input.part, reportedOn, odometerKm);
  const part = (w.parts || []).find((p: any) => p.part === input.part);
  const code = await generateFyCode("WARRANTY_CLAIM", reportedOn);
  const claim = await WarrantyClaim.create({
    code,
    warranty: w._id,
    vehicle: w.vehicle,
    chassisNumber: w.chassisNumber,
    customerName: w.customer?.name || "",
    customerPhone: w.customer?.phone || "",
    part: input.part,
    complaint,
    reportedOn,
    odometerKm,
    underWarranty: cover.covered,
    coverNote: cover.note,
    oldSerial: part?.serial || undefined,
    status: "OPEN",
    history: [{ status: "OPEN", note: complaint, at: new Date(), by: oid(user.userId), byName: user.name }],
    createdBy: oid(user.userId),
    createdByName: user.name,
  });
  await logAudit({ user, action: "CREATE", resource: "WARRANTY", resourceId: String(claim._id), after: { code, chassis: w.chassisNumber, part: input.part, underWarranty: cover.covered } });
  await notifyRoles(
    ["ADMIN", "BUSINESS_HEAD", "STORE_MANAGER"],
    { kind: "WARRANTY", title: `Warranty claim ${code}: ${PART_LABEL[input.part]} · ${w.chassisNumber}`, body: `${w.customer?.name || ""} — ${complaint.slice(0, 120)} (${cover.covered ? "under warranty" : "not covered"})`, href: `/warranty/${w._id}` },
    user.userId
  );
  return claimView(claim.toObject());
}

export interface ClaimUpdate {
  status: "SENT_TO_SUPPLIER" | "RESOLVED" | "REJECTED";
  note?: string;
  resolution?: (typeof CLAIM_RESOLUTIONS)[number];
  newSerial?: string;
  supplierId?: string;
  supplierClaimRef?: string;
  chargeRupees?: number | string;
}

const NEXT: Record<string, string[]> = {
  OPEN: ["SENT_TO_SUPPLIER", "RESOLVED", "REJECTED"],
  SENT_TO_SUPPLIER: ["RESOLVED", "REJECTED"],
  RESOLVED: [],
  REJECTED: [],
};

/** Move a claim on: sent to the supplier, resolved (repaired / replaced / no fault) or rejected. */
export async function updateClaim(user: JWTPayload, id: string, u: ClaimUpdate) {
  if (!(await hasPermission(user.role, "warranty.manage"))) throw new WarrantyError("Only the service desk (warranty manage) can update claims", 403);
  if (!mongoose.isValidObjectId(id)) throw new WarrantyError("Claim not found", 404);
  const claim: any = await WarrantyClaim.findById(id);
  if (!claim) throw new WarrantyError("Claim not found", 404);
  if (!NEXT[claim.status]?.includes(u.status)) throw new WarrantyError(`A ${claim.status.toLowerCase().replace(/_/g, " ")} claim cannot be marked ${String(u.status || "").toLowerCase().replace(/_/g, " ")}`);
  const note = String(u.note || "").trim();
  const before = { status: claim.status };

  if (u.status === "SENT_TO_SUPPLIER") {
    if (u.supplierId) {
      if (!mongoose.isValidObjectId(u.supplierId)) throw new WarrantyError("Choose the supplier");
      const { Supplier } = await import("@/models/Supplier");
      if (!(await Supplier.exists({ _id: u.supplierId }))) throw new WarrantyError("Supplier not found");
      claim.supplier = oid(u.supplierId);
    }
    if (!claim.supplier) throw new WarrantyError("Choose the supplier the part is sent to");
    claim.supplierClaimRef = String(u.supplierClaimRef || "").trim() || undefined;
  }
  if (u.status === "REJECTED" && note.length < 3) throw new WarrantyError("Say why the claim is rejected");

  let serialChange: { field?: string; from?: string; to: string } | null = null;
  if (u.status === "RESOLVED") {
    if (!u.resolution || !CLAIM_RESOLUTIONS.includes(u.resolution)) throw new WarrantyError("Choose how it was resolved: repaired, replaced or no fault found");
    claim.resolution = u.resolution;
    const charge = u.chargeRupees === undefined || u.chargeRupees === "" ? 0 : Math.round(Number(u.chargeRupees) * 100);
    if (!Number.isFinite(charge) || charge < 0) throw new WarrantyError("Charge must be zero or more");
    if (claim.underWarranty && charge > 0 && note.length < 3) throw new WarrantyError("This part is under warranty — say why the customer is charged");
    claim.charge = charge;
    if (u.resolution === "REPLACED") {
      const field = SERIAL_FIELD[claim.part as WarrantyPart];
      const newSerial = String(u.newSerial || "").trim().toUpperCase();
      if (field && newSerial.length < 3) throw new WarrantyError(`Enter the new ${PART_LABEL[claim.part as WarrantyPart].toLowerCase()} number`);
      if (newSerial && claim.oldSerial && newSerial === String(claim.oldSerial).toUpperCase()) throw new WarrantyError("The new number is the same as the old one");
      if (newSerial) {
        claim.newSerial = newSerial;
        serialChange = { field, from: claim.oldSerial, to: newSerial };
      }
    }
  }

  claim.status = u.status;
  if (u.status === "RESOLVED" || u.status === "REJECTED") claim.closedAt = new Date();
  claim.history.push({ status: u.status, note: note || undefined, at: new Date(), by: oid(user.userId), byName: user.name });
  await claim.save();

  // Replaced part: the vehicle and the warranty card carry the new number; cover keeps its end date.
  if (serialChange) {
    const w: any = await Warranty.findById(claim.warranty);
    const p = w?.parts.find((x: any) => x.part === claim.part);
    if (p) {
      if (p.serial) {
        p.replaced = [...(p.replaced || []), { serial: p.serial, on: new Date(), claim: claim.code }];
      }
      p.serial = serialChange.to;
      await w.save();
    }
    if (serialChange.field) await Vehicle.updateOne({ _id: claim.vehicle }, { $set: { [serialChange.field]: serialChange.to } });
  }
  await logAudit({ user, action: "UPDATE", resource: "WARRANTY", resourceId: id, before, after: { status: u.status, resolution: claim.resolution, newSerial: claim.newSerial, charge: claim.charge } });
  if (String(claim.createdBy) !== user.userId) {
    await notifyUsers([claim.createdBy], {
      kind: "WARRANTY",
      title: `Claim ${claim.code} ${u.status === "SENT_TO_SUPPLIER" ? "sent to the supplier" : u.status.toLowerCase()}`,
      body: `${claim.chassisNumber} · ${PART_LABEL[claim.part as WarrantyPart]}${claim.resolution ? ` · ${claim.resolution.toLowerCase().replace(/_/g, " ")}` : ""}${note ? ` — ${note}` : ""}`,
      href: `/warranty/${claim.warranty}`,
    });
  }
  return claimView(claim.toObject());
}

/** Claims list for the register's Claims tab. */
export async function listClaims(user: JWTPayload, q: { status?: string; q?: string }) {
  const scope = await warrantyScope(user);
  const f: any = {};
  if (Object.keys(scope).length) {
    const ids = await Warranty.distinct("_id", scope);
    f.warranty = { $in: ids };
  }
  if (q.status === "open") f.status = { $in: ["OPEN", "SENT_TO_SUPPLIER"] };
  else if (q.status && ["OPEN", "SENT_TO_SUPPLIER", "RESOLVED", "REJECTED"].includes(q.status)) f.status = q.status;
  const text = String(q.q || "").trim();
  if (text) {
    const rx = new RegExp(escapeRx(text), "i");
    f.$or = [{ code: rx }, { chassisNumber: rx }, { customerName: rx }, { customerPhone: rx }];
  }
  const rows = await WarrantyClaim.find(f).sort({ reportedOn: -1, createdAt: -1 }).limit(300).populate("supplier", "name").lean();
  return rows.map(claimView);
}

/** Forget the sync marker (tests, or after a bulk import). */
export function resyncWarranties() {
  forget("warranty:");
}
