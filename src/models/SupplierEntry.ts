import mongoose, { Schema, Document, Model } from "mongoose";

/**
 * Supplier account (creditors). The supplier's bills are the Purchase records; this holds
 * everything else on the account:
 *  - OPENING: what was owed to the supplier before the software (counts like a bill)
 *  - PAYMENT: money paid to the supplier (from a cash / bank account)
 *  - CREDIT_NOTE: a credit note the supplier gave us (defect, short supply, rate difference, scheme)
 *  - DEBIT_NOTE: a debit note we raised on the supplier (goods returned, short supply, rate
 *    billed higher than agreed); like a credit note it reduces what we owe
 *  - DEBIT_NOTE_IN: a debit note the supplier sent us (freight, rate difference, billed short,
 *    interest): it adds to what we owe, like a bill, and payments are set against it
 * A payment, credit note or debit note is set against the oldest unpaid bills first (or a chosen
 * bill); what is not used yet is an advance with the supplier and is used on the next bill.
 * An entry kept "on account" is not set against any bill until Accounts chooses to.
 */
export type SupplierEntryType = "OPENING" | "PAYMENT" | "CREDIT_NOTE" | "DEBIT_NOTE" | "DEBIT_NOTE_IN";

export interface ISupplierAllocation {
  purchase?: mongoose.Types.ObjectId | null;
  opening?: mongoose.Types.ObjectId | null;
  amount: number; // paise
}

export interface ISupplierEntry extends Document {
  code: string;
  supplier: mongoose.Types.ObjectId;
  type: SupplierEntryType;
  date: string; // YYYY-MM-DD (IST)
  amount: number; // paise, incl. GST for a credit note
  /** PAYMENT */
  mode?: "CASH" | "UPI" | "NEFT" | "RTGS" | "IMPS" | "CHEQUE";
  account?: mongoose.Types.ObjectId | null;
  utr?: string;
  /** CREDIT_NOTE: the supplier's own credit-note number (DEBIT_NOTE: their acknowledgement, optional), why, the bill it is for, GST in it */
  supplierRef?: string;
  reason?: string;
  purchase?: mongoose.Types.ObjectId | null;
  gstAmount?: number;
  /** a credit / debit note with no GST at all */
  nonGst?: boolean;
  narration?: string;
  /** kept on account: not set against bills automatically */
  onAccount?: boolean;
  /** set against bills (purchases / an opening balance) */
  allocations: ISupplierAllocation[];
  /** OPENING / DEBIT_NOTE_IN (owed by us): how much of it has been paid */
  settled?: number;
  status: "ACTIVE" | "CANCELLED";
  cancelReason?: string;
  createdBy?: mongoose.Types.ObjectId;
  byName?: string;
  createdAt: Date;
}

const AllocationSchema = new Schema<ISupplierAllocation>(
  {
    purchase: { type: Schema.Types.ObjectId, ref: "Purchase", default: null },
    opening: { type: Schema.Types.ObjectId, ref: "SupplierEntry", default: null },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const SupplierEntrySchema = new Schema<ISupplierEntry>(
  {
    code: { type: String, required: true, unique: true },
    supplier: { type: Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    type: { type: String, enum: ["OPENING", "PAYMENT", "CREDIT_NOTE", "DEBIT_NOTE", "DEBIT_NOTE_IN"], required: true, index: true },
    date: { type: String, required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    mode: { type: String, enum: ["CASH", "UPI", "NEFT", "RTGS", "IMPS", "CHEQUE"] },
    account: { type: Schema.Types.ObjectId, ref: "MoneyAccount", default: null },
    utr: { type: String, trim: true, uppercase: true },
    supplierRef: { type: String, trim: true },
    reason: { type: String, trim: true },
    purchase: { type: Schema.Types.ObjectId, ref: "Purchase", default: null },
    gstAmount: { type: Number, default: 0, min: 0 },
    nonGst: { type: Boolean, default: false },
    narration: { type: String, trim: true },
    onAccount: { type: Boolean, default: false },
    allocations: { type: [AllocationSchema], default: [] },
    settled: { type: Number, default: 0 },
    status: { type: String, enum: ["ACTIVE", "CANCELLED"], default: "ACTIVE", index: true },
    cancelReason: { type: String },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    byName: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
SupplierEntrySchema.index({ supplier: 1, date: 1 });

export const SupplierEntry: Model<ISupplierEntry> =
  mongoose.models.SupplierEntry || mongoose.model<ISupplierEntry>("SupplierEntry", SupplierEntrySchema);
