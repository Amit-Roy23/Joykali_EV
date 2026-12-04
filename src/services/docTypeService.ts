import mongoose from "mongoose";
import { isPartnerRole, JWTPayload } from "@/types";
import { DocType, DocScope, DOC_SCOPES } from "@/models/DocType";
import { CompanyDocument, COMPANY_DOC_TYPES, KEY_COMPANY_DOCS, MULTI_COMPANY_DOCS } from "@/models/CompanyDocument";
import { PartyDocument, KYC_DOC_TYPES, RECOMMENDED_KYC } from "@/models/PartyDocument";
import { EmployeeDocument, EMPLOYEE_DOC_TYPES, REQUIRED_EMPLOYEE_DOCS, SINGLE_EMPLOYEE_DOCS } from "@/models/Hr";
import { hasPermission } from "@/lib/rbac";
import { userCan } from "@/lib/grants";
import { logAudit } from "@/lib/audit";

/**
 * Document types: the built-in ones plus those added later from the screen
 * ("+ New document type"), for company papers, dealer / distributor papers and employee papers.
 * A type added later behaves like a built-in one: it can ask for a number and a valid-till date,
 * keep one current copy (a new upload replaces the old one) or several, and can be put on the
 * checklist of papers everyone should have.
 */

export interface DocTypeInfo {
  code: string;
  label: string;
  hasNumber: boolean;
  hasExpiry: boolean;
  multiple: boolean;
  required: boolean;
  builtin: boolean;
  active: boolean;
  _id?: any;
  used?: number;
}

export class DocTypeError extends Error {
  status: number;
  constructor(m: string, status = 400) {
    super(m);
    this.status = status;
  }
}

export const COMPANY_LABEL: Record<string, string> = {
  TRADE_LICENCE: "Trade licence",
  PAN: "PAN card",
  GST: "GST registration certificate",
  UDYAM: "Udyam (MSME) certificate",
  INCORPORATION: "Partnership deed / incorporation certificate",
  SHOP_ESTABLISHMENT: "Shop & establishment licence",
  PF_REGISTRATION: "PF registration",
  ESI_REGISTRATION: "ESI registration",
  PROFESSIONAL_TAX: "Professional tax enrolment",
  CANCELLED_CHEQUE: "Cancelled cheque / bank letter",
  OEM_DEALERSHIP: "OEM dealership / distribution agreement",
  INSURANCE: "Insurance policy",
  OTHER: "Other document",
};
export const PARTNER_LABEL: Record<string, string> = {
  GST: "GST certificate",
  PAN: "PAN card",
  AADHAAR: "Aadhaar",
  TRADE_LICENSE: "Trade licence",
  UDYAM: "Udyam (MSME) certificate",
  CANCELLED_CHEQUE: "Cancelled cheque",
  AGREEMENT: "Signed agreement",
  PHOTO: "Shop photo",
  OTHER: "Other",
};
export const EMPLOYEE_LABEL: Record<string, string> = {
  PHOTO: "Photo",
  AADHAAR: "Aadhaar card",
  PAN: "PAN card",
  APPOINTMENT_LETTER: "Appointment letter",
  OFFER_LETTER: "Offer letter",
  EDUCATION: "Education certificate",
  EXPERIENCE: "Experience / relieving letter",
  BANK_PROOF: "Bank passbook / cancelled cheque",
  POLICE_VERIFICATION: "Police verification",
  OTHER: "Other document",
};

const COMPANY_EXPIRES = ["TRADE_LICENCE", "SHOP_ESTABLISHMENT", "INSURANCE", "OEM_DEALERSHIP", "PROFESSIONAL_TAX", "OTHER"];
const NO_NUMBER = ["PHOTO", "CANCELLED_CHEQUE", "OTHER", "APPOINTMENT_LETTER", "OFFER_LETTER", "EXPERIENCE", "AGREEMENT"];

export function builtinTypes(scope: DocScope): DocTypeInfo[] {
  const mk = (code: string, label: string, o: Partial<DocTypeInfo>): DocTypeInfo => ({ code, label, hasNumber: !NO_NUMBER.includes(code), hasExpiry: false, multiple: false, required: false, builtin: true, active: true, ...o });
  if (scope === "COMPANY")
    return COMPANY_DOC_TYPES.map((c) => mk(c, COMPANY_LABEL[c], { hasExpiry: COMPANY_EXPIRES.includes(c), multiple: MULTI_COMPANY_DOCS.includes(c), required: KEY_COMPANY_DOCS.includes(c) }));
  if (scope === "PARTNER")
    return KYC_DOC_TYPES.map((c) => mk(c, PARTNER_LABEL[c], { hasExpiry: true, multiple: true, required: (RECOMMENDED_KYC as string[]).includes(c) }));
  return EMPLOYEE_DOC_TYPES.map((c) => mk(c, EMPLOYEE_LABEL[c], { multiple: !SINGLE_EMPLOYEE_DOCS.includes(c), required: (REQUIRED_EMPLOYEE_DOCS as readonly string[]).includes(c) }));
}

const custom = (t: any): DocTypeInfo => ({ _id: t._id, code: t.code, label: t.name, hasNumber: !!t.hasNumber, hasExpiry: !!t.hasExpiry, multiple: !!t.multiple, required: !!t.required, builtin: false, active: t.active !== false });

/** Built-in + added types of one scope ("OTHER" stays last). Switched-off types only when asked. */
export async function docTypes(scope: DocScope, includeInactive = false): Promise<DocTypeInfo[]> {
  const added = (await DocType.find({ scope, ...(includeInactive ? {} : { active: true }) }).sort({ name: 1 }).lean()).map(custom);
  const b = builtinTypes(scope);
  return [...b.filter((t) => t.code !== "OTHER"), ...added, ...b.filter((t) => t.code === "OTHER")];
}

/** The type to upload against; must exist and be switched on. */
export async function resolveDocType(scope: DocScope, code: string): Promise<DocTypeInfo> {
  const b = builtinTypes(scope).find((t) => t.code === code);
  if (b) return b;
  if (/^C_[A-Z0-9_]{2,40}$/.test(code)) {
    const t = await DocType.findOne({ scope, code }).lean();
    if (t && t.active) return custom(t);
    if (t) throw new DocTypeError(`"${t.name}" is switched off — switch it on under Document types to upload it`);
  }
  throw new DocTypeError("Choose the document");
}

/** code → label for showing lists (includes switched-off types so old uploads keep their name). */
export async function labelMap(scope: DocScope) {
  return Object.fromEntries((await docTypes(scope, true)).map((t) => [t.code, t.label])) as Record<string, string>;
}

export async function canManageDocTypes(user: JWTPayload, scope: DocScope) {
  if (isPartnerRole(user.role)) return false;
  if (scope === "COMPANY") return (await userCan(user, "settings.manage")) || (await userCan(user, "accounts.manage"));
  if (scope === "PARTNER") return (await hasPermission(user.role, "kyc.verify")) || (await hasPermission(user.role, "dealer.manage")) || (await hasPermission(user.role, "distributor.manage"));
  return (await hasPermission(user.role, "hr.manage")) || (await hasPermission(user.role, "employee.manage"));
}

async function usage(scope: DocScope, code: string) {
  if (scope === "COMPANY") return CompanyDocument.countDocuments({ docType: code });
  if (scope === "PARTNER") return PartyDocument.countDocuments({ docType: code });
  return EmployeeDocument.countDocuments({ docType: code });
}

function checkScope(scope: string): DocScope {
  if (!(DOC_SCOPES as readonly string[]).includes(scope)) throw new DocTypeError("Unknown document group");
  return scope as DocScope;
}

export async function listDocTypes(user: JWTPayload, scopeRaw: string) {
  const scope = checkScope(scopeRaw);
  const types = await docTypes(scope, true);
  for (const t of types) if (!t.builtin) t.used = await usage(scope, t.code);
  return { scope, types, canManage: await canManageDocTypes(user, scope) };
}

export interface DocTypeInput {
  name?: string;
  hasNumber?: boolean;
  hasExpiry?: boolean;
  multiple?: boolean;
  required?: boolean;
  active?: boolean;
}

const cleanName = (n: any) => String(n || "").trim().replace(/\s+/g, " ").slice(0, 60);

async function nameTaken(scope: DocScope, name: string, exceptId?: string) {
  const low = name.toLowerCase();
  const b = builtinTypes(scope).find((t) => t.label.toLowerCase() === low);
  if (b) return b.label;
  const t = await DocType.findOne({ scope, ...(exceptId ? { _id: { $ne: new mongoose.Types.ObjectId(exceptId) } } : {}) })
    .where("name")
    .equals(name)
    .collation({ locale: "en", strength: 2 })
    .lean();
  return t ? t.name : null;
}

export async function createDocType(user: JWTPayload, scopeRaw: string, input: DocTypeInput) {
  const scope = checkScope(scopeRaw);
  if (!(await canManageDocTypes(user, scope))) throw new DocTypeError("You cannot add document types here", 403);
  const name = cleanName(input.name);
  if (name.length < 3) throw new DocTypeError("Give the document a name (at least 3 letters)");
  if (/^(other|others|misc|document)$/i.test(name)) throw new DocTypeError(`Give it a clear name, e.g. "Fire NOC" — "Other" already exists`);
  const taken = await nameTaken(scope, name);
  if (taken) throw new DocTypeError(`"${taken}" already exists — choose it from the list`, 409);
  const base = "C_" + (name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 34) || "DOC");
  let code = base.length >= 4 ? base : `${base}_DOC`;
  for (let i = 2; await DocType.exists({ scope, code }); i++) code = `${base.slice(0, 34)}_${i}`;
  const t = await DocType.create({
    scope,
    code,
    name,
    hasNumber: !!input.hasNumber,
    hasExpiry: scope !== "EMPLOYEE" && !!input.hasExpiry,
    multiple: scope === "PARTNER" ? true : !!input.multiple,
    required: !!input.required,
    active: true,
    createdByName: user.name,
  });
  await logAudit({ user, action: "CREATE", resource: "SETTINGS", resourceId: String(t._id), after: { documentType: name, scope, code } });
  return custom(t);
}

export async function updateDocType(user: JWTPayload, id: string, input: DocTypeInput) {
  if (!mongoose.isValidObjectId(id)) throw new DocTypeError("Document type not found", 404);
  const t = await DocType.findById(id);
  if (!t) throw new DocTypeError("Document type not found", 404);
  if (!(await canManageDocTypes(user, t.scope))) throw new DocTypeError("Not allowed", 403);
  const before = t.toObject();
  if (input.name !== undefined) {
    const name = cleanName(input.name);
    if (name.length < 3) throw new DocTypeError("Give the document a name (at least 3 letters)");
    const taken = await nameTaken(t.scope, name, id);
    if (taken) throw new DocTypeError(`"${taken}" already exists`, 409);
    t.name = name; // the code stays, so uploaded papers keep their type
  }
  if (input.hasNumber !== undefined) t.hasNumber = !!input.hasNumber;
  if (input.hasExpiry !== undefined) t.hasExpiry = t.scope !== "EMPLOYEE" && !!input.hasExpiry;
  if (input.multiple !== undefined && t.scope !== "PARTNER") t.multiple = !!input.multiple;
  if (input.required !== undefined) t.required = !!input.required;
  if (input.active !== undefined) t.active = !!input.active;
  await t.save();
  await logAudit({ user, action: "UPDATE", resource: "SETTINGS", resourceId: id, before: { name: before.name, active: before.active }, after: { name: t.name, active: t.active, required: t.required } });
  return custom(t);
}

/** Only a type nothing was ever uploaded against can be deleted; otherwise switch it off. */
export async function deleteDocType(user: JWTPayload, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new DocTypeError("Document type not found", 404);
  const t = await DocType.findById(id);
  if (!t) throw new DocTypeError("Document type not found", 404);
  if (!(await canManageDocTypes(user, t.scope))) throw new DocTypeError("Not allowed", 403);
  const n = await usage(t.scope, t.code);
  if (n) throw new DocTypeError(`${n} paper${n > 1 ? "s are" : " is"} filed under "${t.name}" — switch it off instead, so they keep their name`);
  await t.deleteOne();
  await logAudit({ user, action: "DELETE", resource: "SETTINGS", resourceId: id, before: { documentType: t.name, scope: t.scope } });
  return { deleted: true };
}
