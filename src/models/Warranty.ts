import mongoose, { Schema, Document, Model } from "mongoose";

export const WARRANTY_PARTS = ["VEHICLE", "MOTOR", "BATTERY", "CHARGER", "CONTROLLER"] as const;
export type WarrantyPart = (typeof WARRANTY_PARTS)[number];

export interface IWarrantyPart {
  part: WarrantyPart;
  months: number;
  until: Date; // last day covered (IST end of day)
  serial?: string;
  /** Serial numbers this part had before a warranty replacement. */
  replaced?: Array<{ serial: string; on: Date; claim: string }>;
}

/**
 * One warranty per vehicle sold to a retail customer — by the company (Sale) or by a dealer /
 * distributor (PartnerSale). Periods are copied from the vehicle model at the sale, so a later
 * change to the model's warranty never changes a customer's card. Void when the sale is cancelled.
 */
export interface IWarranty extends Omit<Document, "model"> {
  vehicle: mongoose.Types.ObjectId;
  chassisNumber: string;
  model: mongoose.Types.ObjectId;
  modelName: string;
  source: "COMPANY" | "PARTNER";
  sale?: mongoose.Types.ObjectId | null;
  partnerSale?: mongoose.Types.ObjectId | null;
  saleCode: string;
  seller: { type: "COMPANY" | "OUTLET" | "DEALER" | "DISTRIBUTOR"; id?: mongoose.Types.ObjectId | null; name: string };
  soldBy?: mongoose.Types.ObjectId | null;
  customer: { name: string; phone: string; address?: string };
  startDate: Date;
  kmLimit: number; // 0 = no km limit
  parts: IWarrantyPart[];
  status: "ACTIVE" | "VOID";
  voidReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PartSchema = new Schema<IWarrantyPart>(
  {
    part: { type: String, enum: WARRANTY_PARTS, required: true },
    months: { type: Number, required: true, min: 0 },
    until: { type: Date, required: true },
    serial: { type: String, trim: true, uppercase: true },
    replaced: { type: [{ serial: String, on: Date, claim: String, _id: false }], default: undefined },
  },
  { _id: false }
);

const WarrantySchema = new Schema<IWarranty>(
  {
    vehicle: { type: Schema.Types.ObjectId, ref: "Vehicle", required: true, index: true },
    chassisNumber: { type: String, required: true, uppercase: true, trim: true, index: true },
    model: { type: Schema.Types.ObjectId, ref: "VehicleModel", required: true },
    modelName: { type: String, required: true },
    source: { type: String, enum: ["COMPANY", "PARTNER"], required: true },
    sale: { type: Schema.Types.ObjectId, ref: "Sale", default: null, index: true },
    partnerSale: { type: Schema.Types.ObjectId, ref: "PartnerSale", default: null, index: true },
    saleCode: { type: String, required: true },
    seller: {
      type: { type: String, enum: ["COMPANY", "OUTLET", "DEALER", "DISTRIBUTOR"], required: true },
      id: { type: Schema.Types.ObjectId, default: null },
      name: { type: String, default: "" },
    },
    soldBy: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    customer: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, default: "", trim: true },
      address: { type: String, trim: true },
    },
    startDate: { type: Date, required: true, index: true },
    kmLimit: { type: Number, default: 0 },
    parts: { type: [PartSchema], default: [] },
    status: { type: String, enum: ["ACTIVE", "VOID"], default: "ACTIVE", index: true },
    voidReason: { type: String },
  },
  { timestamps: true }
);
// A vehicle has at most one live warranty.
WarrantySchema.index({ vehicle: 1 }, { unique: true, partialFilterExpression: { status: "ACTIVE" }, name: "one_active_warranty" });
WarrantySchema.index({ "seller.id": 1 });
WarrantySchema.index({ "customer.phone": 1 });

export const CLAIM_STATUSES = ["OPEN", "SENT_TO_SUPPLIER", "RESOLVED", "REJECTED"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export const CLAIM_RESOLUTIONS = ["REPAIRED", "REPLACED", "NO_FAULT_FOUND"] as const;

export interface IWarrantyClaim extends Document {
  code: string; // JKWC/2026-27/0001
  warranty: mongoose.Types.ObjectId;
  vehicle: mongoose.Types.ObjectId;
  chassisNumber: string;
  customerName: string;
  customerPhone: string;
  part: WarrantyPart;
  complaint: string;
  reportedOn: Date;
  odometerKm?: number;
  /** Worked out when the claim is logged: the part's warranty date (and km limit) on the day reported. */
  underWarranty: boolean;
  coverNote: string;
  status: ClaimStatus;
  resolution?: (typeof CLAIM_RESOLUTIONS)[number];
  oldSerial?: string;
  newSerial?: string;
  supplier?: mongoose.Types.ObjectId | null;
  supplierClaimRef?: string;
  charge: number; // paise charged to the customer (outside warranty)
  history: Array<{ status: ClaimStatus; note?: string; at: Date; by: mongoose.Types.ObjectId; byName: string }>;
  createdBy: mongoose.Types.ObjectId;
  createdByName: string;
  closedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const WarrantyClaimSchema = new Schema<IWarrantyClaim>(
  {
    code: { type: String, required: true, unique: true },
    warranty: { type: Schema.Types.ObjectId, ref: "Warranty", required: true, index: true },
    vehicle: { type: Schema.Types.ObjectId, ref: "Vehicle", required: true, index: true },
    chassisNumber: { type: String, required: true },
    customerName: { type: String, required: true },
    customerPhone: { type: String, default: "" },
    part: { type: String, enum: WARRANTY_PARTS, required: true },
    complaint: { type: String, required: true, trim: true },
    reportedOn: { type: Date, required: true, index: true },
    odometerKm: { type: Number, min: 0 },
    underWarranty: { type: Boolean, required: true },
    coverNote: { type: String, default: "" },
    status: { type: String, enum: CLAIM_STATUSES, default: "OPEN", index: true },
    resolution: { type: String, enum: CLAIM_RESOLUTIONS },
    oldSerial: { type: String },
    newSerial: { type: String, uppercase: true, trim: true },
    supplier: { type: Schema.Types.ObjectId, ref: "Supplier", default: null },
    supplierClaimRef: { type: String, trim: true },
    charge: { type: Number, default: 0, min: 0 },
    history: {
      type: [{ status: String, note: String, at: Date, by: { type: Schema.Types.ObjectId, ref: "User" }, byName: String, _id: false }],
      default: [],
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, default: "" },
    closedAt: { type: Date },
  },
  { timestamps: true }
);

export const Warranty: Model<IWarranty> = mongoose.models.Warranty || mongoose.model<IWarranty>("Warranty", WarrantySchema);
export const WarrantyClaim: Model<IWarrantyClaim> =
  mongoose.models.WarrantyClaim || mongoose.model<IWarrantyClaim>("WarrantyClaim", WarrantyClaimSchema);
