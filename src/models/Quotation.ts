import mongoose, { Schema, Document, model, models, Model } from "mongoose";

/**
 * Quotation (price offer) to a customer, dealer or any business — not a tax invoice and moves no
 * stock or money. Lines are priced before GST; GST is CGST+SGST or IGST by the buyer's state.
 * Other charges (registration, insurance …) carry no GST and are added after it.
 *
 * Life: DRAFT → SENT → ACCEPTED → CONVERTED (a sale / order was made from it), or REJECTED /
 * CANCELLED. A DRAFT or SENT quote past its valid-until date reads as EXPIRED (worked out on read).
 */
export type QuotationStatus = "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "CONVERTED";
export const QUOTATION_STATUSES: QuotationStatus[] = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "CANCELLED", "CONVERTED"];
export type QuotationPartyKind = "CUSTOMER" | "DEALER" | "DISTRIBUTOR" | "BUSINESS";
export type QuotationLineKind = "MODEL" | "ITEM" | "CUSTOM";

export interface IQuotationLine {
  kind: QuotationLineKind;
  model?: mongoose.Types.ObjectId | null;
  item?: mongoose.Types.ObjectId | null;
  description: string;
  spec?: string;
  hsn: string;
  unit: string;
  qty: number;
  rate: number; // paise per unit, before GST
  discount: number; // paise, on the whole line
  gstRate: number;
  nonGst: boolean;
  taxable: number; // paise
  tax: number; // paise
}

export interface IQuotation extends Document {
  code: string;
  revision: number;
  revisedFrom?: mongoose.Types.ObjectId | null;
  date: string; // IST YYYY-MM-DD
  validUntil: string; // IST YYYY-MM-DD
  priceList: "RETAIL" | "DEALER" | "DISTRIBUTOR";
  party: {
    kind: QuotationPartyKind;
    ref?: mongoose.Types.ObjectId | null;
    name: string;
    contactPerson?: string;
    phone?: string;
    email?: string;
    address?: string;
    gstin?: string;
    stateCode: string;
  };
  lines: IQuotationLine[];
  extras: Array<{ label: string; amount: number }>;
  interState: boolean;
  taxable: number;
  tax: number;
  extrasTotal: number;
  total: number;
  subject?: string;
  notes?: string;
  terms: string[];
  status: QuotationStatus;
  statusNote?: string;
  convertedRef?: string;
  convertedSale?: mongoose.Types.ObjectId | null;
  /** Who it was for before each "Move to dealer". */
  movedFrom?: Array<{ kind: string; ref?: mongoose.Types.ObjectId | null; name: string; phone?: string; at: Date; byName?: string }>;
  history: Array<{ status: string; at: Date; by?: mongoose.Types.ObjectId; byName?: string; note?: string }>;
  outlet?: mongoose.Types.ObjectId | null;
  createdBy: mongoose.Types.ObjectId;
  byName: string;
  createdAt: Date;
  updatedAt: Date;
}

const LineSchema = new Schema<IQuotationLine>(
  {
    kind: { type: String, enum: ["MODEL", "ITEM", "CUSTOM"], required: true },
    model: { type: Schema.Types.ObjectId, ref: "VehicleModel", default: null },
    item: { type: Schema.Types.ObjectId, ref: "Item", default: null },
    description: { type: String, required: true, trim: true },
    spec: { type: String, trim: true, default: "" },
    hsn: { type: String, trim: true, default: "" },
    unit: { type: String, trim: true, default: "PCS" },
    qty: { type: Number, required: true, min: 0.01 },
    rate: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    gstRate: { type: Number, default: 0, min: 0, max: 28 },
    nonGst: { type: Boolean, default: false },
    taxable: { type: Number, required: true },
    tax: { type: Number, required: true },
  },
  { _id: false }
);

const QuotationSchema = new Schema<IQuotation>(
  {
    code: { type: String, required: true, unique: true },
    revision: { type: Number, default: 0 },
    revisedFrom: { type: Schema.Types.ObjectId, ref: "Quotation", default: null },
    date: { type: String, required: true },
    validUntil: { type: String, required: true },
    priceList: { type: String, enum: ["RETAIL", "DEALER", "DISTRIBUTOR"], default: "RETAIL" },
    party: {
      kind: { type: String, enum: ["CUSTOMER", "DEALER", "DISTRIBUTOR", "BUSINESS"], required: true },
      ref: { type: Schema.Types.ObjectId, default: null },
      name: { type: String, required: true, trim: true },
      contactPerson: { type: String, trim: true, default: "" },
      phone: { type: String, trim: true, default: "" },
      email: { type: String, trim: true, lowercase: true, default: "" },
      address: { type: String, trim: true, default: "" },
      gstin: { type: String, trim: true, uppercase: true, default: "" },
      stateCode: { type: String, required: true },
    },
    lines: { type: [LineSchema], default: [] },
    extras: { type: [{ label: { type: String, trim: true }, amount: Number, _id: false }], default: [] },
    interState: { type: Boolean, default: false },
    taxable: { type: Number, required: true },
    tax: { type: Number, required: true },
    extrasTotal: { type: Number, default: 0 },
    total: { type: Number, required: true },
    subject: { type: String, trim: true, default: "" },
    notes: { type: String, trim: true, default: "" },
    terms: { type: [String], default: [] },
    status: { type: String, enum: QUOTATION_STATUSES, default: "DRAFT", index: true },
    statusNote: { type: String, trim: true, default: "" },
    convertedRef: { type: String, trim: true, default: "" },
    convertedSale: { type: Schema.Types.ObjectId, ref: "Sale", default: null },
    movedFrom: { type: [{ kind: String, ref: { type: Schema.Types.ObjectId, default: null }, name: String, phone: String, at: Date, byName: String, _id: false }], default: [] },
    history: { type: [{ status: String, at: Date, by: { type: Schema.Types.ObjectId, ref: "User" }, byName: String, note: String, _id: false }], default: [] },
    outlet: { type: Schema.Types.ObjectId, ref: "Outlet", default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    byName: { type: String, default: "" },
  },
  { timestamps: true }
);
QuotationSchema.index({ createdAt: -1 });
QuotationSchema.index({ "party.phone": 1 });

export const Quotation: Model<IQuotation> = (models.Quotation as Model<IQuotation>) || model<IQuotation>("Quotation", QuotationSchema);
