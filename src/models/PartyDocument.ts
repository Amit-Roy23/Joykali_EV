import mongoose, { Schema, Document, Model } from "mongoose";

/** KYC and agreement papers of a distributor / dealer. Company staff verify them. */
export const KYC_DOC_TYPES = ["GST", "PAN", "AADHAAR", "TRADE_LICENSE", "UDYAM", "CANCELLED_CHEQUE", "AGREEMENT", "PHOTO", "OTHER"] as const;
/** Also asked for (not needed to activate): the four papers of a firm. */
export const RECOMMENDED_KYC: KycDocType[] = ["TRADE_LICENSE", "PAN", "GST", "UDYAM"];
export type KycDocType = (typeof KYC_DOC_TYPES)[number];
/** Needed before a partner account can be activated. */
export const REQUIRED_KYC: KycDocType[] = ["GST", "PAN", "AGREEMENT"];

export interface IPartyDocument extends Document {
  partyType: "DEALER" | "DISTRIBUTOR";
  party: mongoose.Types.ObjectId;
  docType: KycDocType | `C_${string}`;
  number?: string;
  /** For OTHER: what the paper is. */
  title?: string;
  validTill?: Date | null;
  file?: mongoose.Types.ObjectId | null;
  fileName?: string;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  remarks?: string;
  uploadedBy: mongoose.Types.ObjectId;
  verifiedBy?: mongoose.Types.ObjectId | null;
  verifiedByName?: string;
  verifiedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PartyDocumentSchema = new Schema<IPartyDocument>(
  {
    partyType: { type: String, enum: ["DEALER", "DISTRIBUTOR"], required: true },
    party: { type: Schema.Types.ObjectId, required: true, index: true },
    // built-in types, or a type added later (code "C_…", see DocType)
      docType: { type: String, required: true, validate: { validator: (v: string) => (KYC_DOC_TYPES as readonly string[]).includes(v) || /^C_[A-Z0-9_]{2,40}$/.test(v), message: "Unknown document type" } },
    number: { type: String, trim: true, uppercase: true },
    title: { type: String, trim: true },
    validTill: { type: Date, default: null },
    file: { type: Schema.Types.ObjectId, ref: "StoredFile", default: null },
    fileName: { type: String },
    status: { type: String, enum: ["PENDING", "VERIFIED", "REJECTED"], default: "PENDING", index: true },
    remarks: { type: String, trim: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    verifiedByName: { type: String },
    verifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const PartyDocument: Model<IPartyDocument> =
  mongoose.models.PartyDocument || mongoose.model<IPartyDocument>("PartyDocument", PartyDocumentSchema);
