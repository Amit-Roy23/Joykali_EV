import mongoose from "mongoose";
import { JWTPayload } from "@/types";
import { CompanyDocument, COMPANY_DOC_TYPES, KEY_COMPANY_DOCS, MULTI_COMPANY_DOCS } from "@/models/CompanyDocument";
import { StoredFile } from "@/models/StoredFile";
import { Setting } from "@/models/Setting";
import { hasPermission } from "@/lib/rbac";
import { userCan } from "@/lib/grants";
import { logAudit } from "@/lib/audit";
import { checkDocNumber, fileProblem, UploadFile } from "@/lib/docRules";

/**
 * Company papers kept in one place so they can be produced at once (bank, PF / ESI office,
 * GST officer, OEM, tenders). One current copy per paper — a new upload replaces the old one,
 * which stays as history. Numbers are checked; GSTIN must carry the company PAN.
 * Papers with a validity date show as expiring 30 days ahead, and expired after.
 */

export const COMPANY_DOC_LABEL: Record<string, string> = {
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

export class CompanyDocError extends Error {
  status: number;
  constructor(m: string, status = 400) {
    super(m);
    this.status = status;
  }
}

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const DAY = 86400000;

export async function canViewCompanyDocs(user: JWTPayload) {
  return (await userCan(user, "settings.manage")) || (await userCan(user, "accounts.view")) || (await userCan(user, "hr.manage"));
}
export async function canManageCompanyDocs(user: JWTPayload) {
  return (await userCan(user, "settings.manage")) || (await userCan(user, "accounts.manage"));
}

export function expiryState(validTill?: Date | null, now = new Date()) {
  if (!validTill) return { state: "NONE" as const, days: null };
  const days = Math.floor((new Date(validTill).getTime() - now.getTime()) / DAY);
  return { state: days < 0 ? ("EXPIRED" as const) : days <= 30 ? ("EXPIRING" as const) : ("VALID" as const), days };
}

export async function listCompanyDocs(user: JWTPayload) {
  if (!(await canViewCompanyDocs(user))) throw new CompanyDocError("Not allowed", 403);
  const all = await CompanyDocument.find().sort({ createdAt: -1 }).lean();
  const current = all.filter((d) => d.status === "CURRENT").map((d) => ({ ...d, expiry: expiryState(d.validTill) }));
  const key = KEY_COMPANY_DOCS.map((t) => {
    const d = current.find((x) => x.docType === t);
    return { docType: t, label: COMPANY_DOC_LABEL[t], status: !d ? "MISSING" : d.expiry.state === "EXPIRED" ? "EXPIRED" : d.expiry.state === "EXPIRING" ? "EXPIRING" : "OK" };
  });
  return {
    current,
    history: all.filter((d) => d.status === "REPLACED"),
    key,
    expiring: current.filter((d) => d.expiry.state === "EXPIRING" || d.expiry.state === "EXPIRED").length,
    types: COMPANY_DOC_TYPES.map((t) => ({ type: t, label: COMPANY_DOC_LABEL[t], multi: MULTI_COMPANY_DOCS.includes(t) })),
    canManage: await canManageCompanyDocs(user),
  };
}

export interface CompanyDocInput {
  docType: string;
  title?: string;
  number?: string;
  issuedOn?: string;
  validTill?: string;
  note?: string;
  file?: UploadFile | null;
}

export async function uploadCompanyDoc(user: JWTPayload, input: CompanyDocInput) {
  if (!(await canManageCompanyDocs(user))) throw new CompanyDocError("Only Admin or Accounts can upload company documents", 403);
  const type = input.docType as any;
  if (!(COMPANY_DOC_TYPES as readonly string[]).includes(type)) throw new CompanyDocError("Choose the document");
  if (!input.file) throw new CompanyDocError("Attach the file (PDF, JPG or PNG)");
  const bad = fileProblem(input.file);
  if (bad) throw new CompanyDocError(bad);
  const title = String(input.title || "").trim().slice(0, 100);
  if (type === "OTHER" && title.length < 2) throw new CompanyDocError("Say what the document is");
  const num = checkDocNumber(type, input.number);
  if (num.error) throw new CompanyDocError(num.error);
  if (["PAN", "GST", "UDYAM"].includes(type) && !num.number) throw new CompanyDocError(`Enter the ${type === "GST" ? "GSTIN" : type === "UDYAM" ? "Udyam number" : "PAN"} as well`);
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (input.issuedOn && !day.test(input.issuedOn)) throw new CompanyDocError("Issue date is not valid");
  if (input.validTill && !day.test(input.validTill)) throw new CompanyDocError("Valid-till date is not valid");
  if (input.issuedOn && input.validTill && input.validTill < input.issuedOn) throw new CompanyDocError("Valid-till date is before the issue date");
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  if (input.issuedOn && input.issuedOn > today) throw new CompanyDocError("Issue date is in the future");

  // GSTIN carries the PAN (characters 3–12): they must agree.
  const warnings: string[] = [];
  const settings: any = await Setting.findOne().select("gstin pan").lean();
  const curPan = (await CompanyDocument.findOne({ docType: "PAN", status: "CURRENT" }).select("number").lean())?.number || settings?.pan || "";
  const curGst = (await CompanyDocument.findOne({ docType: "GST", status: "CURRENT" }).select("number").lean())?.number || settings?.gstin || "";
  if (type === "GST" && curPan && num.number.slice(2, 12) !== curPan) throw new CompanyDocError(`This GSTIN carries PAN ${num.number.slice(2, 12)}, but the company PAN is ${curPan}`);
  if (type === "PAN" && curGst && curGst.slice(2, 12) !== num.number) throw new CompanyDocError(`The company GSTIN ${curGst} carries PAN ${curGst.slice(2, 12)}, not ${num.number}`);
  // Fill the invoice settings when they are blank; point out a difference otherwise.
  const set: any = {};
  if (type === "GST") {
    if (!settings?.gstin) set.gstin = num.number;
    else if (settings.gstin !== num.number) warnings.push(`Company Settings (invoices) still show GSTIN ${settings.gstin} — update it there if this certificate is the right one.`);
  }
  if (type === "PAN") {
    if (!settings?.pan) set.pan = num.number;
    else if (settings.pan !== num.number) warnings.push(`Company Settings (invoices) still show PAN ${settings.pan} — update it there if this card is the right one.`);
  }
  if (Object.keys(set).length && settings) {
    await Setting.updateOne({ _id: settings._id }, { $set: set });
    warnings.push(`Company Settings ${Object.keys(set).map((k) => k.toUpperCase()).join(" and ")} filled from this document.`);
  }

  const file = await StoredFile.create({ name: input.file.name, contentType: input.file.type, size: input.file.data.length, data: input.file.data, uploadedBy: oid(user.userId) });
  let replaced = 0;
  if (!MULTI_COMPANY_DOCS.includes(type)) {
    replaced = (await CompanyDocument.updateMany({ docType: type, status: "CURRENT" }, { $set: { status: "REPLACED", replacedAt: new Date() } })).modifiedCount;
  }
  const doc = await CompanyDocument.create({
    docType: type,
    title: title || undefined,
    number: num.number || undefined,
    issuedOn: input.issuedOn || null,
    validTill: input.validTill ? new Date(`${input.validTill}T23:59:59+05:30`) : null,
    note: String(input.note || "").trim().slice(0, 200) || undefined,
    file: file._id,
    fileName: input.file.name,
    status: "CURRENT",
    uploadedBy: oid(user.userId),
    uploadedByName: user.name,
  });
  const exp = expiryState(doc.validTill);
  if (exp.state === "EXPIRED") warnings.push("This copy has already expired — upload the renewed one when you have it.");
  await logAudit({ user, action: "UPLOAD", resource: "SETTINGS", resourceId: String(doc._id), after: { document: COMPANY_DOC_LABEL[type], title, number: num.number, replaced } });
  return { doc, replaced, warnings };
}

/** Remove a wrong upload; the copy it replaced (if any) becomes current again. */
export async function deleteCompanyDoc(user: JWTPayload, id: string) {
  if (!(await canManageCompanyDocs(user))) throw new CompanyDocError("Not allowed", 403);
  if (!mongoose.isValidObjectId(id)) throw new CompanyDocError("Document not found", 404);
  const d = await CompanyDocument.findById(id);
  if (!d) throw new CompanyDocError("Document not found", 404);
  const wasCurrent = d.status === "CURRENT";
  await d.deleteOne();
  await StoredFile.deleteOne({ _id: d.file });
  let restored = false;
  if (wasCurrent && !MULTI_COMPANY_DOCS.includes(d.docType)) {
    const prev = await CompanyDocument.findOne({ docType: d.docType, status: "REPLACED" }).sort({ createdAt: -1 });
    if (prev) {
      prev.status = "CURRENT";
      prev.replacedAt = null;
      await prev.save();
      restored = true;
    }
  }
  await logAudit({ user, action: "DELETE", resource: "SETTINGS", resourceId: id, before: { document: COMPANY_DOC_LABEL[d.docType], title: d.title, number: d.number } });
  return { deleted: true, restored };
}

/** For the dashboard: company papers expired or expiring within 30 days. */
export async function companyDocAlerts() {
  const soon = new Date(Date.now() + 30 * DAY);
  const docs = await CompanyDocument.find({ status: "CURRENT", validTill: { $ne: null, $lte: soon } }).select("docType title validTill").lean();
  return docs.map((d) => ({ label: d.docType === "OTHER" && d.title ? d.title : COMPANY_DOC_LABEL[d.docType], ...expiryState(d.validTill) }));
}

export async function hasCompanyDocPermissionToOpen(user: JWTPayload) {
  return (await canViewCompanyDocs(user)) || (await hasPermission(user.role, "settings.manage"));
}
