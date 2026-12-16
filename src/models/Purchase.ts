import mongoose, { Schema, Document, Model } from "mongoose";
import { PaymentStatus, PaymentMode } from "@/types";

export interface IPurchaseItem {
  /** VEHICLE = chassis-wise vehicles of a model; ITEM = parts / accessories / batteries / chargers. */
  kind?: "VEHICLE" | "ITEM";
  model?: mongoose.Types.ObjectId | null;
  item?: mongoose.Types.ObjectId | null;
  description?: string;
  /** Warehouse this line was received into (defaults to the purchase's warehouse). */
  warehouse?: mongoose.Types.ObjectId | null;
  serials?: string[];
  quantity: number;
  unitCost: number; // in paise
  gstRate: number; // e.g. 5
  /** a "without GST" item bought without GST (rate 0) */
  nonGst?: boolean;
  totalCost: number; // in paise
}

export interface IPaymentRecord {
  amount: number; // in paise
  date: Date;
  mode: PaymentMode;
  reference?: string;
  notes?: string;
  /** Cash / bank account it was paid from (Accounts). */
  account?: mongoose.Types.ObjectId | null;
  byName?: string;
  /** set from a supplier payment / credit note (Supplier account); its cash moves once, from there */
  entry?: mongoose.Types.ObjectId | null;
}

export interface IPurchase extends Document {
  purchaseCode: string;
  supplier: mongoose.Types.ObjectId;
  invoiceNumber: string;
  invoiceDate: Date;
  lineItems: IPurchaseItem[];
  subTotal: number; // in paise
  gstAmount: number; // in paise
  totalAmount: number; // in paise
  paymentStatus: PaymentStatus;
  payments: IPaymentRecord[];
  notes?: string;
  /** Warehouse the goods were received into. */
  warehouse?: mongoose.Types.ObjectId | null;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PurchaseItemSchema = new Schema<IPurchaseItem>(
  {
    kind: { type: String, enum: ["VEHICLE", "ITEM"], default: "VEHICLE" },
    model: { type: Schema.Types.ObjectId, ref: "VehicleModel", default: null },
    item: { type: Schema.Types.ObjectId, ref: "Item", default: null },
    description: { type: String },
    warehouse: { type: Schema.Types.ObjectId, ref: "Warehouse", default: null },
    serials: { type: [String], default: undefined },
    quantity: { type: Number, required: true, min: 1 },
    unitCost: { type: Number, required: true },
    gstRate: { type: Number, required: true, default: 5 },
    nonGst: { type: Boolean, default: false },
    totalCost: { type: Number, required: true },
  },
  { _id: false }
);

const PaymentRecordSchema = new Schema<IPaymentRecord>(
  {
    amount: { type: Number, required: true },
    date: { type: Date, required: true, default: Date.now },
    mode: { type: String, enum: ["CASH", "UPI", "BANK", "FINANCE", "CREDIT_NOTE", "DEBIT_NOTE", "ADVANCE"], required: true },
    reference: { type: String },
    notes: { type: String },
    account: { type: Schema.Types.ObjectId, ref: "MoneyAccount", default: null },
    byName: { type: String },
    entry: { type: Schema.Types.ObjectId, ref: "SupplierEntry", default: null },
  },
  { _id: false }
);

const PurchaseSchema = new Schema<IPurchase>(
  {
    purchaseCode: { type: String, required: true, unique: true, index: true },
    supplier: { type: Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    invoiceNumber: { type: String, required: true, trim: true },
    invoiceDate: { type: Date, required: true, default: Date.now },
    lineItems: [PurchaseItemSchema],
    subTotal: { type: Number, required: true, default: 0 },
    gstAmount: { type: Number, required: true, default: 0 },
    totalAmount: { type: Number, required: true, default: 0 },
    paymentStatus: {
      type: String,
      enum: ["UNPAID", "PARTIAL", "PAID"],
      default: "UNPAID",
      index: true,
    },
    payments: [PaymentRecordSchema],
    notes: { type: String },
    warehouse: { type: Schema.Types.ObjectId, ref: "Warehouse", default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export const Purchase: Model<IPurchase> =
  mongoose.models.Purchase || mongoose.model<IPurchase>("Purchase", PurchaseSchema);

