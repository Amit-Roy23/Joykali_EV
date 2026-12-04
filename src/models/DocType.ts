import mongoose, { Schema, Document, Model } from "mongoose";

/**
 * A document type the company adds later, beyond the built-in ones: e.g. "Fire NOC" for the
 * company, "Shop rent agreement" for dealers, "Driving licence" for employees.
 * Codes start with "C_" so they never clash with built-in types.
 */
export const DOC_SCOPES = ["COMPANY", "PARTNER", "EMPLOYEE"] as const;
export type DocScope = (typeof DOC_SCOPES)[number];

export interface IDocType extends Document {
  scope: DocScope;
  code: string;
  name: string;
  /** Ask for a number (licence no., registration no.). */
  hasNumber: boolean;
  /** Ask for a valid-till date (company / dealer papers). */
  hasExpiry: boolean;
  /** Several current copies allowed; otherwise a new upload replaces the old one. */
  multiple: boolean;
  /** Shown on the checklist as a paper everyone should have. */
  required: boolean;
  active: boolean;
  createdByName?: string;
  createdAt: Date;
}

const DocTypeSchema = new Schema<IDocType>(
  {
    scope: { type: String, enum: DOC_SCOPES as unknown as string[], required: true, index: true },
    code: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    hasNumber: { type: Boolean, default: false },
    hasExpiry: { type: Boolean, default: false },
    multiple: { type: Boolean, default: false },
    required: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    createdByName: String,
  },
  { timestamps: true }
);
DocTypeSchema.index({ scope: 1, code: 1 }, { unique: true });

export const DocType: Model<IDocType> = mongoose.models.DocType || mongoose.model<IDocType>("DocType", DocTypeSchema);
