import { isTempChassis } from "@/lib/vehicleNo";
import { tempChassisTag } from "@/lib/codeGenerator";
import mongoose from "mongoose";
import { JWTPayload, Permission } from "@/types";
import { hasPermission, canManageRole } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { assertUnused } from "@/lib/references";
import { Supplier } from "@/models/Supplier";
import { Territory } from "@/models/Territory";
import { Outlet } from "@/models/Outlet";
import { Department, Shift, Holiday, EmployeeDocument, LeaveType } from "@/models/Hr";
import { Warehouse } from "@/models/Warehouse";
import { VehicleModel } from "@/models/VehicleModel";
import { Vehicle } from "@/models/Vehicle";
import { Item, ItemStock } from "@/models/Item";
import { Dealer } from "@/models/Dealer";
import { Distributor } from "@/models/Distributor";
import { FleetVehicle } from "@/models/FleetVehicle";
import { User } from "@/models/User";
import { SalaryStructure } from "@/models/SalaryStructure";
import { ReportingHistory } from "@/models/ReportingHistory";
import { TerritoryAssignment } from "@/models/TerritoryAssignment";
import { MoneyAccount } from "@/models/Accounts";
import { IncentiveScheme } from "@/models/IncentiveScheme";
import { PartyDocument } from "@/models/PartyDocument";
import { CreditLimitChange } from "@/models/CreditLimitChange";
import { StoredFile } from "@/models/StoredFile";
import { Notification } from "@/models/Notification";
import { IncentiveLedger } from "@/models/IncentiveLedger";

export class RecordError extends Error {
  status: number;
  constructor(m: string, status = 400) {
    super(m);
    this.status = status;
  }
}
const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const t = (v: any) => String(v ?? "").trim();

/* ------------------------------------------------------------------ */
/* Delete: one place, same rules for every master record                */
/* ------------------------------------------------------------------ */

interface Kind {
  model: mongoose.Model<any>;
  modelName: string;
  label: (doc: any) => string;
  permission: Permission;
  /** References that do not block (they are removed together with the record). */
  ignore?: string[];
  /** Extra rule before deleting (throw to refuse). */
  check?: (doc: any, user: JWTPayload) => Promise<void> | void;
  /** Rule checked after the usage scan (so the where-used list comes first). */
  finalCheck?: (doc: any) => Promise<void> | void;
  /** Remove the records that belong to it. */
  cascade?: (doc: any) => Promise<void>;
  canDeactivate?: boolean;
}

const KINDS: Record<string, Kind> = {
  supplier: { model: Supplier, modelName: "Supplier", label: (d) => `Supplier ${d.name}`, permission: "purchase.manage" },
  territory: {
    model: Territory,
    modelName: "Territory",
    label: (d) => `${d.kind === "ZONE" ? "Zone" : d.kind === "DISTRICT" ? "District" : "Area"} ${d.name}`,
    permission: "network.manage",
  },
  outlet: { model: Outlet, modelName: "Outlet", label: (d) => `Outlet ${d.name}`, permission: "outlet.manage" },
  department: {
    model: Department,
    modelName: "Department",
    label: (d) => `Department ${d.name}`,
    permission: "hr.manage",
  },
  shift: {
    model: Shift,
    modelName: "Shift",
    label: (d) => `Shift ${d.name}`,
    permission: "hr.manage",
    check: (d) => {
      if (d.isDefault) throw new RecordError("The default shift cannot be deleted — make another shift the default first");
    },
  },
  warehouse: {
    model: Warehouse,
    modelName: "Warehouse",
    label: (d) => `Warehouse ${d.name}`,
    permission: "warehouse.manage",
    check: async (d) => {
      if ((await Warehouse.countDocuments({ status: "ACTIVE" })) <= 1 && d.status === "ACTIVE") throw new RecordError("This is the only warehouse — add another one first");
    },
  },
  model: { model: VehicleModel, modelName: "VehicleModel", label: (d) => `Model ${d.name || d.modelName || d.code}`, permission: "inventory.manage" },
  item: {
    model: Item,
    modelName: "Item",
    label: (d) => `Item ${d.name}`,
    permission: "inventory.manage",
    // empty stock rows (never moved) do not block; any movement does
    check: async (d) => {
      if (await ItemStock.exists({ item: d._id, qty: { $ne: 0 } })) throw new RecordError(`Item ${d.name} still has stock — it cannot be deleted. Mark it inactive instead.`, 409);
    },
    ignore: ["ItemStock"],
    cascade: async (d) => {
      await ItemStock.deleteMany({ item: d._id, qty: 0 });
    },
  },
  dealer: {
    model: Dealer,
    modelName: "Dealer",
    label: (d) => `Dealer ${d.name}`,
    permission: "dealer.manage",
    ignore: ["User", "PartyDocument", "CreditLimitChange"],
    check: async (d) => assertLoginsUnused("dealer", d._id),
    cascade: async (d) => cascadeParty("dealer", d._id),
  },
  distributor: {
    model: Distributor,
    modelName: "Distributor",
    label: (d) => `Distributor ${d.name}`,
    permission: "distributor.manage",
    ignore: ["User", "PartyDocument", "CreditLimitChange"],
    check: async (d) => assertLoginsUnused("distributor", d._id),
    cascade: async (d) => cascadeParty("distributor", d._id),
  },
  fleet: { model: FleetVehicle, modelName: "FleetVehicle", label: (d) => `Fleet vehicle ${d.registrationNo}`, permission: "fleet.manage" },
  employee: {
    model: User,
    modelName: "User",
    label: (d) => `${d.name} (${d.employeeCode})`,
    permission: "employee.manage",
    // what an unused new joiner has: their salary set-up, manager history, documents, area history, a blank incentive line
    ignore: ["SalaryStructure", "ReportingHistory", "EmployeeDocument", "TerritoryAssignment", "Setting", "StoredFile", "Department", "IncentiveLedger"],
    check: async (d, user) => {
      if (String(d._id) === user.userId) throw new RecordError("You cannot delete your own login", 403);
      if (!canManageRole(user.role, d.role)) throw new RecordError(`You cannot delete a ${d.role.replace("_", " ").toLowerCase()}`, 403);
      if (d.role === "ADMIN" && (await User.countDocuments({ role: "ADMIN", status: "ACTIVE" })) <= 1) throw new RecordError("This is the only Admin — it cannot be deleted");
    },
    finalCheck: async (d) => {
      if (await IncentiveLedger.exists({ employee: d._id, totalEarned: { $ne: 0 } })) throw new RecordError(`${d.name} has earned incentives — mark them inactive instead`, 409);
    },
    cascade: async (d) => {
      await SalaryStructure.deleteMany({ employee: d._id });
      await ReportingHistory.deleteMany({ employee: d._id });
      await TerritoryAssignment.deleteMany({ employee: d._id });
      await IncentiveLedger.deleteMany({ employee: d._id });
      const docs = await EmployeeDocument.find({ employee: d._id }).select("file").lean();
      await StoredFile.deleteMany({ _id: { $in: docs.map((x: any) => x.file).filter(Boolean).concat(d.profile?.photo ? [d.profile.photo] : []) } });
      await EmployeeDocument.deleteMany({ employee: d._id });
      await Department.updateMany({ head: d._id }, { $set: { head: null } });
      await Notification.deleteMany({ user: d._id });
    },
    canDeactivate: true,
  },
  "money-account": {
    model: MoneyAccount,
    modelName: "MoneyAccount",
    label: (d) => `Account ${d.name}`,
    permission: "accounts.manage",
    check: async (d) => {
      if (d.isDefault) throw new RecordError(`${d.name} is the default ${d.kind === "CASH" ? "cash" : "bank"} account — make another one the default first`);
      if (d.openingBalance) throw new RecordError(`${d.name} has an opening balance — close it instead of deleting`, 409);
    },
  },
  "leave-type": {
    model: LeaveType,
    modelName: "LeaveType",
    label: (d) => `Leave type ${d.name}`,
    permission: "hr.manage",
  },
  holiday: {
    model: Holiday,
    modelName: "Holiday",
    label: (d) => `Holiday ${d.name}`,
    permission: "hr.manage",
    check: (d) => {
      const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
      if (d.date < today) throw new RecordError("Past holidays cannot be removed — payroll may already use them");
    },
  },
  scheme: {
    model: IncentiveScheme,
    modelName: "IncentiveScheme",
    label: (d) => `Scheme ${d.name}`,
    permission: "scheme.create",
    check: (d) => {
      if (!["DRAFT", "REJECTED"].includes(d.status)) throw new RecordError("Only a draft or rejected scheme can be deleted — archive an approved one instead", 409);
    },
  },
};

async function assertLoginsUnused(field: "dealer" | "distributor", partyId: any) {
  const logins = await User.find({ [field]: partyId }).select("_id name").lean();
  for (const u of logins) await assertUnused("User", u._id, `The login of ${u.name}`, { ignore: ["SalaryStructure", "Setting"], canDeactivate: false });
}
async function cascadeParty(field: "dealer" | "distributor", partyId: any) {
  const type = field === "dealer" ? "DEALER" : "DISTRIBUTOR";
  const docs = await PartyDocument.find({ partyType: type, party: partyId }).select("file").lean();
  await StoredFile.deleteMany({ _id: { $in: docs.map((x: any) => x.file).filter(Boolean) } });
  await PartyDocument.deleteMany({ partyType: type, party: partyId });
  await CreditLimitChange.deleteMany({ partyType: type, party: partyId });
  await User.deleteMany({ [field]: partyId });
}

export const DELETABLE = Object.keys(KINDS);

export async function deleteRecord(user: JWTPayload, kind: string, id: string) {
  const k = KINDS[kind];
  if (!k) throw new RecordError("Unknown record type", 404);
  if (!(await hasPermission(user.role, k.permission))) throw new RecordError("You do not have permission to delete this", 403);
  if (!mongoose.isValidObjectId(id)) throw new RecordError("Not found", 404);
  const doc: any = await k.model.findById(id).lean();
  if (!doc) throw new RecordError("Not found (already deleted?)", 404);
  if (k.check) await k.check(doc, user);
  await assertUnused(k.modelName, doc._id, k.label(doc), { ignore: k.ignore, canDeactivate: k.canDeactivate !== false });
  if (k.finalCheck) await k.finalCheck(doc);
  if (k.cascade) await k.cascade(doc);
  await k.model.deleteOne({ _id: doc._id });
  // a dealer / distributor credited to an FSE / ASM changes their recruitment incentive
  if ((kind === "dealer" || kind === "distributor") && doc.recruitedBy) {
    const { recalcRecruitment } = await import("./incentiveService");
    await recalcRecruitment([doc.recruitedBy], doc.onboardingDate);
  }
  await logAudit({ user, action: "DELETE", resource: "SETTINGS", resourceId: id, before: { kind, label: k.label(doc) } });
  return { ok: true, deleted: k.label(doc) };
}

/* ------------------------------------------------------------------ */
/* Edits that were missing                                              */
/* ------------------------------------------------------------------ */

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Supplier create / update with proper checks. */
export async function saveSupplier(user: JWTPayload, input: any, id?: string) {
  if (!(await hasPermission(user.role, "purchase.manage"))) throw new RecordError("Not allowed", 403);
  const data: any = {
    name: t(input.name),
    gstin: t(input.gstin).toUpperCase(),
    contactPerson: t(input.contactPerson),
    phone: t(input.phone),
    email: t(input.email).toLowerCase(),
    address: t(input.address),
    city: t(input.city),
    state: t(input.state) || "West Bengal",
  };
  if (data.name.length < 2) throw new RecordError("Enter the supplier name");
  if (data.gstin && !GSTIN.test(data.gstin)) throw new RecordError("GSTIN does not look right (15 characters, e.g. 19ABCDE1234F1Z5)");
  if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) throw new RecordError("Email is not valid");
  if (!data.phone) throw new RecordError("Enter a phone number");
  if (!data.city) throw new RecordError("Enter the city");
  if (input.isActive !== undefined) data.isActive = !!input.isActive;
  const dupe = await Supplier.findOne({ name: new RegExp(`^${data.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), ...(id ? { _id: { $ne: id } } : {}) }).select("_id").lean();
  if (dupe) throw new RecordError("A supplier with this name already exists", 409);
  if (id) {
    if (!mongoose.isValidObjectId(id)) throw new RecordError("Not found", 404);
    const s = await Supplier.findByIdAndUpdate(id, { $set: data }, { new: true });
    if (!s) throw new RecordError("Supplier not found", 404);
    await logAudit({ user, action: "UPDATE", resource: "PURCHASE", resourceId: id, after: data });
    return s;
  }
  const s = await Supplier.create({ ...data, isActive: true });
  await logAudit({ user, action: "CREATE", resource: "PURCHASE", resourceId: String(s._id), after: data });
  return s;
}

/** Rename / recode / switch off a territory. Its kind and place in the tree do not change. */
export async function updateTerritory(user: JWTPayload, id: string, input: any) {
  if (!(await hasPermission(user.role, "network.manage"))) throw new RecordError("Not allowed", 403);
  if (!mongoose.isValidObjectId(id)) throw new RecordError("Not found", 404);
  const tr: any = await Territory.findById(id);
  if (!tr) throw new RecordError("Territory not found", 404);
  if (input.name !== undefined) {
    if (t(input.name).length < 2) throw new RecordError("Enter a name");
    tr.name = t(input.name);
  }
  if (input.code !== undefined) {
    const code = t(input.code).toUpperCase();
    if (!/^[A-Z0-9-]{2,16}$/.test(code)) throw new RecordError("Code: 2–16 letters, numbers or dashes");
    if (await Territory.exists({ code, _id: { $ne: tr._id } })) throw new RecordError("That code is already used", 409);
    tr.code = code;
  }
  if (input.state !== undefined && t(input.state)) tr.state = t(input.state);
  if (input.isActive !== undefined) {
    if (!input.isActive) {
      if (await Territory.exists({ parent: tr._id, isActive: true })) throw new RecordError("Switch off the districts / areas inside it first");
      if (await User.exists({ territories: tr._id, status: "ACTIVE" })) throw new RecordError("Staff are still assigned here — move them first (Field team areas)");
    }
    tr.isActive = !!input.isActive;
  }
  await tr.save();
  await logAudit({ user, action: "UPDATE", resource: "DEALER", resourceId: id, after: { territory: tr.name, code: tr.code, isActive: tr.isActive } });
  return tr;
}

export async function updateOutlet(user: JWTPayload, id: string, input: any) {
  if (!(await hasPermission(user.role, "outlet.manage"))) throw new RecordError("Not allowed", 403);
  if (!mongoose.isValidObjectId(id)) throw new RecordError("Not found", 404);
  const o: any = await Outlet.findById(id);
  if (!o) throw new RecordError("Outlet not found", 404);
  for (const f of ["name", "address", "city", "pincode", "phone"]) if (input[f] !== undefined) o[f] = t(input[f]);
  if (!o.name || !o.address || !o.city) throw new RecordError("Name, address and city are needed");
  if (o.pincode && !/^\d{6}$/.test(o.pincode)) throw new RecordError("PIN code must be 6 digits");
  if (input.territoryId !== undefined) o.territory = input.territoryId && mongoose.isValidObjectId(input.territoryId) ? oid(input.territoryId) : null;
  if (input.managerId !== undefined) o.manager = input.managerId && mongoose.isValidObjectId(input.managerId) ? oid(input.managerId) : null;
  if (input.status && ["ACTIVE", "INACTIVE"].includes(input.status)) {
    if (input.status === "INACTIVE" && (await Vehicle.exists({ currentLocationOutlet: o._id, status: { $ne: "SOLD" } }))) throw new RecordError("Move the vehicles out of this outlet before closing it");
    o.status = input.status;
  }
  await o.save();
  await logAudit({ user, action: "UPDATE", resource: "OUTLET", resourceId: id, after: { name: o.name, status: o.status } });
  return o;
}

export async function updateHoliday(user: JWTPayload, id: string, input: any) {
  if (!(await hasPermission(user.role, "hr.manage"))) throw new RecordError("Not allowed", 403);
  if (!mongoose.isValidObjectId(id)) throw new RecordError("Not found", 404);
  const h: any = await Holiday.findById(id);
  if (!h) throw new RecordError("Holiday not found", 404);
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  if (h.date < today) throw new RecordError("Past holidays cannot be changed — payroll may already use them");
  if (input.date !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date < today) throw new RecordError("Choose today or a later date");
    if (await Holiday.exists({ date: input.date, _id: { $ne: h._id } })) throw new RecordError("There is already a holiday on that date", 409);
    h.date = input.date;
  }
  if (input.name !== undefined) {
    if (!t(input.name)) throw new RecordError("Enter a name");
    h.name = t(input.name);
  }
  if (input.kind && ["NATIONAL", "FESTIVAL", "OPTIONAL"].includes(input.kind)) h.kind = input.kind;
  await h.save();
  await logAudit({ user, action: "UPDATE", resource: "SETTINGS", resourceId: id, after: { holiday: h.name, date: h.date } });
  return h;
}

/** Correct a vehicle's details (typing mistakes) while unsold; after the sale only fill in numbers that were never recorded. */
export async function updateVehicleDetails(user: JWTPayload, id: string, input: any) {
  if (!(await hasPermission(user.role, "inventory.manage"))) throw new RecordError("Not allowed", 403);
  if (!mongoose.isValidObjectId(id)) throw new RecordError("Not found", 404);
  const v: any = await Vehicle.findById(id);
  if (!v) throw new RecordError("Vehicle not found", 404);
  // A sold vehicle's numbers are on the customer's invoice: they can only be filled in where they
  // were never recorded (blank, or the temporary TBA tag), not changed.
  const sold = v.status === "SOLD";
  const blank = (x: any) => !String(x || "").trim();
  const before = { chassisNumber: v.chassisNumber, motorNumber: v.motorNumber, batteryNumber: v.batteryNumber, color: v.color };
  if (input.chassisNumber !== undefined && t(input.chassisNumber).toUpperCase() !== v.chassisNumber) {
    const c = t(input.chassisNumber).toUpperCase();
    if (sold && !isTempChassis(v.chassisNumber)) throw new RecordError("A sold vehicle's chassis number cannot be changed — it is on the customer's invoice", 409);
    if (!c) {
      // left blank: a vehicle still on its TBA tag keeps it; clearing a real number puts a tag back,
      // only while the vehicle is still the company's stock (not sold / sent to a partner)
      if (!isTempChassis(v.chassisNumber)) {
        if (!["IN_STOCK", "AT_OUTLET"].includes(v.status)) throw new RecordError("Enter the chassis number — it is needed once a vehicle is sold or sent to a partner");
        v.chassisNumber = await tempChassisTag();
      }
    } else {
      if (/^TBA-/.test(c)) throw new RecordError("Type the real chassis number (TBA tags are given by the system)");
      if (!/^[A-Z0-9-]{5,25}$/.test(c)) throw new RecordError("Chassis number: 5–25 letters / numbers");
      if (await Vehicle.exists({ chassisNumber: c, _id: { $ne: v._id } })) throw new RecordError("Another vehicle already has this chassis number", 409);
      v.chassisNumber = c;
    }
  }
  if (input.motorNumber !== undefined && t(input.motorNumber).toUpperCase() !== (v.motorNumber || "")) {
    if (sold && !blank(v.motorNumber)) throw new RecordError("A sold vehicle's motor number cannot be changed", 409);
    v.motorNumber = t(input.motorNumber).toUpperCase();
  }
  if (input.batteryNumber !== undefined && t(input.batteryNumber).toUpperCase() !== (v.batteryNumber || "")) {
    if (sold && !blank(v.batteryNumber)) throw new RecordError("A sold vehicle's battery number cannot be changed", 409);
    v.batteryNumber = t(input.batteryNumber).toUpperCase();
  }
  if (input.color !== undefined && (t(input.color) || "Not stated") !== v.color) {
    if (sold) throw new RecordError("A sold vehicle's colour cannot be changed", 409);
    v.color = t(input.color) || "Not stated";
  }
  if (!input.reason || t(input.reason).length < 3) throw new RecordError("Say why it is being corrected");
  await v.save();
  await logAudit({ user, action: "UPDATE", resource: "VEHICLE", resourceId: id, before, after: { chassisNumber: v.chassisNumber, motorNumber: v.motorNumber, batteryNumber: v.batteryNumber, color: v.color, reason: t(input.reason) } });
  return v;
}

/** Leave type create / update. Quotas apply from the leave year; past leave keeps its type. */
export async function saveLeaveType(user: JWTPayload, input: any, id?: string) {
  if (!(await hasPermission(user.role, "hr.manage"))) throw new RecordError("Not allowed", 403);
  const code = t(input.code).toUpperCase();
  const data: any = {
    code,
    name: t(input.name),
    annualQuota: Number(input.annualQuota ?? 0),
    carryForwardMax: Number(input.carryForwardMax ?? 0),
    paid: input.paid !== false && input.paid !== "false",
    encashable: !!input.encashable && input.encashable !== "false",
    halfDayAllowed: input.halfDayAllowed !== false && input.halfDayAllowed !== "false",
  };
  if (input.isActive !== undefined) data.isActive = !!input.isActive && input.isActive !== "false";
  if (!/^[A-Z]{2,6}$/.test(code)) throw new RecordError("Code: 2–6 letters (e.g. CL, SL, ML)");
  if (data.name.length < 2) throw new RecordError("Enter a name");
  for (const k of ["annualQuota", "carryForwardMax"]) if (!Number.isFinite(data[k]) || data[k] < 0 || data[k] > 365) throw new RecordError("Days must be between 0 and 365");
  if (!data.paid) data.encashable = false;
  if (await LeaveType.exists({ code, ...(id ? { _id: { $ne: id } } : {}) })) throw new RecordError("That code is already used", 409);
  const doc = id ? await LeaveType.findByIdAndUpdate(id, { $set: data }, { new: true }) : await LeaveType.create({ ...data, isActive: true });
  if (!doc) throw new RecordError("Leave type not found", 404);
  await logAudit({ user, action: id ? "UPDATE" : "CREATE", resource: "SETTINGS", resourceId: String(doc._id), after: data });
  return doc;
}

/**
 * Remove a purchase entered by mistake — only while nothing from it has been used:
 * no payment to the supplier, every vehicle still in stock where it arrived and never moved,
 * every part / battery still on the shelf. Stock is reversed and the entry deleted; the audit
 * log keeps a full copy.
 */
export async function deletePurchaseEntry(user: JWTPayload, id: string, reason: string) {
  if (!(await hasPermission(user.role, "purchase.manage"))) throw new RecordError("Only the Managing Partner / Admin can remove a purchase entry", 403);
  if (!mongoose.isValidObjectId(id)) throw new RecordError("Purchase not found", 404);
  if (!reason || t(reason).length < 5) throw new RecordError("Say why the purchase entry is being removed");
  const { Purchase } = await import("@/models/Purchase");
  const { StockMovement } = await import("@/models/StockMovement");
  const { ItemSerial, ItemMovement } = await import("@/models/Item");
  const { withTransaction } = await import("@/lib/db");
  const p: any = await Purchase.findById(id).lean();
  if (!p) throw new RecordError("Purchase not found", 404);
  if ((p.payments || []).length) throw new RecordError("A payment to the supplier is recorded against this purchase — it cannot be removed. Raise a debit note / return with the supplier instead.", 409);

  const vehicles: any[] = await Vehicle.find({ purchase: p._id }).select("chassisNumber status currentLocationType warehouse batteryRemoved").lean();
  const moved = vehicles.filter((v) => v.status !== "IN_STOCK" || v.currentLocationType !== "WAREHOUSE" || v.batteryRemoved);
  if (moved.length) throw new RecordError(`Vehicles from this purchase are already sold, allocated or moved (${moved.slice(0, 5).map((v) => v.chassisNumber).join(", ")}) — it cannot be removed`, 409);
  if (vehicles.length) {
    const extra = await StockMovement.countDocuments({ vehicle: { $in: vehicles.map((v) => v._id) }, movementType: { $ne: "INWARD" } });
    if (extra) throw new RecordError("Vehicles from this purchase have moved since they arrived — it cannot be removed", 409);
  }
  const itemLines = (p.lineItems || []).filter((l: any) => l.kind === "ITEM" && l.item);
  for (const l of itemLines) {
    const wh = l.warehouse || p.warehouse;
    const st: any = await ItemStock.findOne({ item: l.item, warehouse: wh, condition: "GOOD" }).lean();
    if (!st || st.qty < l.quantity) throw new RecordError(`Some of the ${l.description || "items"} from this purchase are already sold or moved — it cannot be removed`, 409);
    if ((l.serials || []).length) {
      const inStock = await ItemSerial.countDocuments({ item: l.item, serialNo: { $in: l.serials }, status: "IN_STOCK", warehouse: wh });
      if (inStock !== l.serials.length) throw new RecordError(`Serial-numbered ${l.description || "items"} from this purchase are already used — it cannot be removed`, 409);
    }
  }

  await withTransaction(async (session) => {
    const S = session;
    for (const l of itemLines) {
      const wh = l.warehouse || p.warehouse;
      const r = await ItemStock.updateOne({ item: l.item, warehouse: wh, condition: "GOOD", qty: { $gte: l.quantity } }, { $inc: { qty: -l.quantity } }, { session: S });
      if (!r.modifiedCount) throw new RecordError("Stock changed while removing — try again", 409);
      if ((l.serials || []).length) await ItemSerial.deleteMany({ item: l.item, serialNo: { $in: l.serials }, status: "IN_STOCK" }, { session: S });
    }
    await ItemMovement.deleteMany({ reference: p.purchaseCode, type: "PURCHASE" }, { session: S });
    if (vehicles.length) {
      await StockMovement.deleteMany({ vehicle: { $in: vehicles.map((v) => v._id) } }, { session: S });
      await Vehicle.deleteMany({ _id: { $in: vehicles.map((v) => v._id) }, status: "IN_STOCK" }, { session: S });
    }
    await Purchase.deleteOne({ _id: p._id }, { session: S });
  });
  await logAudit({ user, action: "DELETE", resource: "PURCHASE", resourceId: id, before: { ...p, vehicles: vehicles.map((v) => v.chassisNumber) }, after: { reason: t(reason) } });
  return { ok: true, removed: p.purchaseCode, vehicles: vehicles.length, itemLines: itemLines.length };
}
