import mongoose from "mongoose";
import "@/models"; // register every model so the scan sees all references

/**
 * Safe delete for master data. Before a record is deleted, every model is scanned for a field that
 * points at it (ref: "<Model>", also inside arrays and sub-documents). If anything still points at it,
 * the delete is refused with a plain list ("used in 12 sales, 3 purchases") — the record should then be
 * marked inactive instead, so history, invoices and GST records stay intact.
 */

const LABEL: Record<string, string> = {
  Sale: "sales",
  Purchase: "purchases",
  Vehicle: "vehicles",
  StockMovement: "stock movements",
  LedgerEntry: "ledger entries",
  DeliveryOrder: "delivery orders",
  ChannelOrder: "orders",
  NetworkOrder: "orders",
  PartnerSale: "partner sales",
  PayrollEntry: "payslips",
  IncentiveLedger: "incentive records",
  AttendancePunch: "attendance punches",
  AttendanceDay: "attendance days",
  LeaveRequest: "leave requests",
  Voucher: "vouchers",
  Expense: "expenses",
  PaymentRequest: "payment requests",
  ItemStock: "stock records",
  ItemMovement: "item movements",
  ItemSerial: "serial numbers",
  PartsSale: "parts sales",
  BatteryJob: "battery jobs",
  WarehouseTransfer: "warehouse transfers",
  StockTransfer: "stock transfers",
  User: "staff / logins",
  Dealer: "dealers",
  Distributor: "distributors",
  Outlet: "outlets",
  Territory: "territories",
  TerritoryAssignment: "area assignment history",
  CashHandover: "cash handovers",
  SecurityDeposit: "security deposits",
  PartyDocument: "KYC documents",
  PartnerTarget: "partner targets",
  PaymentAdvice: "payment advices",
  CreditLimitChange: "credit limit changes",
};

/** Models that never block a delete (logs and personal inbox). */
const NEVER_BLOCK = new Set(["Notification", "AuditLog", "Counter"]);

function refPaths(schema: mongoose.Schema, target: string, prefix = ""): string[] {
  const out: string[] = [];
  schema.eachPath((p, type: any) => {
    const full = prefix + p;
    const ref = type?.options?.ref ?? type?.caster?.options?.ref ?? type?.options?.type?.[0]?.ref;
    if (ref === target) out.push(full);
    const sub: mongoose.Schema | undefined = type?.schema;
    if (sub) out.push(...refPaths(sub, target, full + "."));
  });
  return out;
}

/** Fields that point at a record without declaring which model (a dealer OR a distributor). */
const PARTY_FIELDS: Array<[string, string]> = [
  ["ChannelOrder", "party"],
  ["DeliveryOrder", "party"],
  ["LedgerEntry", "party"],
  ["NetworkOrder", "buyer"],
  ["NetworkOrder", "seller"],
  ["PartnerSale", "seller"],
  ["PartnerSale", "buyer"],
  ["PartnerTarget", "party"],
  ["PaymentAdvice", "party"],
  ["SecurityDeposit", "party"],
  ["PartyDocument", "party"],
  ["CreditLimitChange", "party"],
];
const UNDECLARED: Record<string, Array<[string, string]>> = {
  Dealer: PARTY_FIELDS,
  Distributor: PARTY_FIELDS,
  MoneyAccount: [["LedgerEntry", "book"]],
};

export interface Usage {
  model: string;
  label: string;
  count: number;
}

/** Everything that points at <modelName>#id, except the listed models (cascaded or harmless). */
export async function usagesOf(modelName: string, id: any, opts: { ignore?: string[] } = {}): Promise<Usage[]> {
  const oid = new mongoose.Types.ObjectId(String(id));
  const ignore = new Set([...(opts.ignore || []), ...NEVER_BLOCK]);
  const out: Usage[] = [];
  for (const [name, model] of Object.entries(mongoose.models)) {
    if (ignore.has(name)) continue;
    const paths = [...refPaths(model.schema, modelName), ...(UNDECLARED[modelName] || []).filter(([m]) => m === name).map(([, p]) => p)];
    if (!paths.length) continue;
    const f: any = { $or: paths.map((p) => ({ [p]: oid })) };
    if (name === modelName) f._id = { $ne: oid }; // a record never blocks itself
    const count = await model.countDocuments(f);
    if (count) out.push({ model: name, label: LABEL[name] || name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase() + "s", count });
  }
  return out;
}

export class InUseError extends Error {
  status = 409;
  usages: Usage[];
  constructor(what: string, usages: Usage[], canDeactivate: boolean) {
    super(
      `${what} cannot be deleted — it is used in ${usages.map((u) => `${u.count} ${u.label}`).join(", ")}.` +
        (canDeactivate ? " Mark it inactive instead: it stays in old records but is no longer offered for new ones." : "")
    );
    this.usages = usages;
  }
}

/** Throws InUseError when anything still points at the record. */
export async function assertUnused(modelName: string, id: any, what: string, opts: { ignore?: string[]; canDeactivate?: boolean } = {}) {
  const u = await usagesOf(modelName, id, opts);
  if (u.length) throw new InUseError(what, u, opts.canDeactivate !== false);
}
