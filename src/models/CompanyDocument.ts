import mongoose, { Schema, Document, Model } from "mongoose";

/** The company's own registration papers: trade licence, PAN, GST, Udyam, PF / ESI codes … */
export const COMPANY_DOC_TYPES = [
  "TRADE_LICENCE",
  "PAN",
  "GST",
  "UDYAM",
  "INCORPORATION",
  "SHOP_ESTABLISHMENT",
  "PF_REGISTRATION",
  "ESI_REGISTRATION",
  "PROFESSIONAL_TAX",
  "CANCELLED_CHEQUE",
  "OEM_DEALERSHIP",
  "INSURANCE",
  "OTHER",
] as const;
export type CompanyDocType = (typeof COMPANY_DOC_TYPES)[number];
/** Several current copies allowed (each policy / each paper); all others keep one current copy. */
export const MULTI_COMPANY_DOCS: CompanyDocType[] = ["INSURANCE", "OEM_DEALERSHIP", "OTHER"];
/** The core four every company file should have. */
export const KEY_COMPANY_DOCS: CompanyDocType[] = ["TRADE_LICENCE", "PAN", "GST", "UDYAM"];

export interface ICompanyDocument extends Document {
  docType: CompanyDocType | `C_${string}`;
  title?: string;
  number?: string;
  issuedOn?: string | null;
  validTill?: Date | null;
  note?: string;
  file: mongoose.Types.ObjectId;
  fileName?: string;
  status: "CURRENT" | "REPLACED";
  replacedAt?: Date | null;
  uploadedBy: mongoose.Types.ObjectId;
  uploadedByName: string;
  createdAt: Date;
}

const CompanyDocumentSchema = new Schema<ICompanyDocument>(
  {
    // built-in types, or a type added later (code "C_…", see DocType)
      docType: { type: String, required: true, validate: { validator: (v: string) => (COMPANY_DOC_TYPES as readonly string[]).includes(v) || /^C_[A-Z0-9_]{2,40}$/.test(v), message: "Unknown document type" }, index: true },
    title: { type: String, trim: true },
    number: { type: String, trim: true },
    issuedOn: { type: String, default: null },
    validTill: { type: Date, default: null },
    note: { type: String, trim: true },
    file: { type: Schema.Types.ObjectId, ref: "StoredFile", required: true },
    fileName: String,
    status: { type: String, enum: ["CURRENT", "REPLACED"], default: "CURRENT", index: true },
    replacedAt: { type: Date, default: null },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    uploadedByName: { type: String, required: true },
  },
  { timestamps: true }
);

export const CompanyDocument: Model<ICompanyDocument> =
  mongoose.models.CompanyDocument || mongoose.model<ICompanyDocument>("CompanyDocument", CompanyDocumentSchema);
