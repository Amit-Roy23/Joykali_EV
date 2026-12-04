import mongoose from "mongoose";
import { EMPLOYEE_ROLES, JWTPayload, UserRole } from "@/types";
import { User } from "@/models/User";
import { StoredFile } from "@/models/StoredFile";
import { SalaryStructure } from "@/models/SalaryStructure";
import { EmployeeDocument, EMPLOYEE_DOC_TYPES, REQUIRED_EMPLOYEE_DOCS, SINGLE_EMPLOYEE_DOCS } from "@/models/Hr";
import { canManageRole, hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { checkDocNumber, fileProblem, UploadFile } from "@/lib/docRules";
import { HrError } from "./hrService";

/**
 * Employee papers: photo, Aadhaar, PAN, appointment letter (the four every employee should
 * have for PF / ESI and audits) plus offer letter, education, experience, bank proof, police
 * verification and anything else.
 *  - one current copy per paper; a new upload replaces the old one, which stays as history
 *  - Aadhaar and PAN numbers are checked (Aadhaar check digit, PAN format) and may not belong
 *    to another employee
 *  - verified by HR, never by the person who uploaded it or by the employee themselves
 *  - a verified paper cannot be deleted, only replaced
 */

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const same = (a: any, b: any) => !!a && !!b && String(a) === String(b);
export const DOC_LABEL: Record<string, string> = {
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

/** SELF = the employee; HR = hr.manage; MANAGER = employee.manage over this person's level. */
async function access(user: JWTPayload, employee: any): Promise<"SELF" | "HR" | "MANAGER" | null> {
  if (same(user.userId, employee._id)) return "SELF";
  if (await hasPermission(user.role, "hr.manage")) return "HR";
  if ((await hasPermission(user.role, "employee.manage")) && canManageRole(user.role, employee.role as UserRole)) return "MANAGER";
  return null;
}

async function loadEmployee(id: string) {
  if (!mongoose.isValidObjectId(id)) throw new HrError("Employee not found", 404);
  const e = await User.findById(id).select("name employeeCode role status profile").lean();
  if (!e) throw new HrError("Employee not found", 404);
  return e;
}

/** Which required papers are missing / waiting for HR / verified. */
export function checklist(docs: Array<{ docType: string; verified?: boolean; replaced?: boolean; file?: any }>) {
  return REQUIRED_EMPLOYEE_DOCS.map((t) => {
    // a number typed in without the paper itself does not count
    const d = docs.find((x) => x.docType === t && !x.replaced && x.file);
    return { docType: t, label: DOC_LABEL[t], status: !d ? "MISSING" : d.verified ? "VERIFIED" : "PENDING" } as const;
  });
}

export async function listEmployeeDocs(user: JWTPayload, employeeId: string) {
  const emp = await loadEmployee(employeeId);
  const who = await access(user, emp);
  if (!who) throw new HrError("Not allowed", 403);
  const all = await EmployeeDocument.find({ employee: emp._id }).sort({ createdAt: -1 }).lean();
  const current = all.filter((d) => !d.replaced);
  return {
    docs: current,
    history: all.filter((d) => d.replaced),
    checklist: checklist(all),
    canUpload: true,
    canVerify: who !== "SELF" && (await hasPermission(user.role, "hr.manage")),
  };
}

export async function uploadEmployeeDoc(user: JWTPayload, employeeId: string, input: { docType: string; number?: string; title?: string; file?: UploadFile | null }) {
  const emp = await loadEmployee(employeeId);
  const who = await access(user, emp);
  if (!who) throw new HrError("Not allowed", 403);
  if (emp.status !== "ACTIVE" && who === "SELF") throw new HrError("Your login is no longer active");
  const type = input.docType;
  if (!(EMPLOYEE_DOC_TYPES as readonly string[]).includes(type)) throw new HrError("Choose a document type");
  if (!input.file) throw new HrError(`Attach the ${DOC_LABEL[type].toLowerCase()} (PDF, JPG or PNG)`);
  const bad = fileProblem(input.file);
  if (bad) throw new HrError(bad);
  if (type === "PHOTO" && input.file.type === "application/pdf") throw new HrError("The photo must be a JPG or PNG image");
  const num = checkDocNumber(type, input.number);
  if (num.error) throw new HrError(num.error);
  if ((type === "AADHAAR" || type === "PAN") && !num.number) throw new HrError(`Enter the ${type === "PAN" ? "PAN" : "Aadhaar"} number as well`);
  const title = String(input.title || "").trim().slice(0, 80);
  if (type === "OTHER" && title.length < 2) throw new HrError("Say what the document is (e.g. Driving licence)");

  const warnings: string[] = [];
  if (type === "AADHAAR" || type === "PAN") {
    const clash: any = await EmployeeDocument.findOne({ docType: type, number: num.number, replaced: { $ne: true }, employee: { $ne: emp._id } }).populate("employee", "name employeeCode").lean();
    if (clash) throw new HrError(`This ${type === "PAN" ? "PAN" : "Aadhaar"} number is already on file for ${clash.employee?.name || "another employee"} (${clash.employee?.employeeCode || ""})`, 409);
  }
  if (type === "PAN") {
    const sal = await SalaryStructure.findOne({ employee: emp._id, status: { $in: ["APPROVED", "PENDING_APPROVAL"] } }).sort({ effectiveFrom: -1 }).select("pan").lean();
    if (sal?.pan && sal.pan !== num.number) warnings.push(`The PAN on the salary record is ${sal.pan} — correct it with a salary revision if this card is right.`);
  }

  const file = await StoredFile.create({ name: input.file.name, contentType: input.file.type, size: input.file.data.length, data: input.file.data, uploadedBy: oid(user.userId) });
  const single = SINGLE_EMPLOYEE_DOCS.includes(type);
  const replacedOld = single ? await EmployeeDocument.updateMany({ employee: emp._id, docType: type, replaced: { $ne: true } }, { $set: { replaced: true, replacedAt: new Date() } }) : null;
  const d = await EmployeeDocument.create({
    employee: emp._id,
    docType: type as any,
    number: num.number || undefined,
    title: title || undefined,
    file: file._id,
    fileName: input.file.name,
    uploadedBy: oid(user.userId),
    uploadedByName: user.name,
  });
  if (type === "PHOTO") await User.updateOne({ _id: emp._id }, { $set: { "profile.photo": file._id } });
  await logAudit({ user, action: "UPLOAD", resource: "EMPLOYEE", resourceId: String(emp._id), after: { document: DOC_LABEL[type], title, replaced: replacedOld?.modifiedCount || 0 } });
  return { doc: d, replaced: replacedOld?.modifiedCount || 0, warnings };
}

export async function verifyEmployeeDoc(user: JWTPayload, docId: string) {
  if (!(await hasPermission(user.role, "hr.manage"))) throw new HrError("Only HR verifies documents", 403);
  if (!mongoose.isValidObjectId(docId)) throw new HrError("Document not found", 404);
  const d = await EmployeeDocument.findById(docId);
  if (!d) throw new HrError("Document not found", 404);
  if (d.replaced) throw new HrError("A newer copy of this paper has been uploaded — verify that one");
  if (same(d.uploadedBy, user.userId)) throw new HrError("Someone other than the uploader must verify", 403);
  if (same(d.employee, user.userId)) throw new HrError("You cannot verify your own documents", 403);
  d.verified = true;
  d.verifiedByName = user.name;
  await d.save();
  await logAudit({ user, action: "APPROVE", resource: "EMPLOYEE", resourceId: String(d.employee), after: { verified: DOC_LABEL[d.docType] } });
  return d;
}

/** Remove a wrong upload. Verified papers stay (upload a new copy instead). */
export async function deleteEmployeeDoc(user: JWTPayload, docId: string) {
  if (!mongoose.isValidObjectId(docId)) throw new HrError("Document not found", 404);
  const d = await EmployeeDocument.findById(docId);
  if (!d) throw new HrError("Document not found", 404);
  const emp = await loadEmployee(String(d.employee));
  const who = await access(user, emp);
  if (!who) throw new HrError("Not allowed", 403);
  if (d.verified) throw new HrError("A verified document cannot be deleted — upload a new copy to replace it");
  if (who === "SELF" && !same(d.uploadedBy, user.userId)) throw new HrError("Ask HR to remove a document they uploaded", 403);
  const wasCurrent = !d.replaced;
  await d.deleteOne();
  if (d.file) await StoredFile.deleteOne({ _id: d.file });
  // Deleting the current copy brings back the one it replaced.
  if (wasCurrent && SINGLE_EMPLOYEE_DOCS.includes(d.docType)) {
    const prev = await EmployeeDocument.findOne({ employee: d.employee, docType: d.docType, replaced: true }).sort({ createdAt: -1 });
    if (prev) {
      prev.replaced = false;
      prev.replacedAt = null;
      await prev.save();
    }
    if (d.docType === "PHOTO") await User.updateOne({ _id: d.employee }, { $set: { "profile.photo": prev?.file || null } });
  }
  await logAudit({ user, action: "DELETE", resource: "EMPLOYEE", resourceId: String(d.employee), before: { document: DOC_LABEL[d.docType], fileName: d.fileName } });
  return { deleted: true };
}

/** Active employees missing any of the four required papers (or with papers not yet verified). */
export async function documentGaps(user: JWTPayload) {
  if (!(await hasPermission(user.role, "hr.manage")) && !(await hasPermission(user.role, "employee.manage"))) throw new HrError("Not allowed", 403);
  const people = await User.find({ status: "ACTIVE", role: { $in: [...EMPLOYEE_ROLES] } }).select("name employeeCode designation role").sort({ name: 1 }).lean();
  const docs = await EmployeeDocument.find({ employee: { $in: people.map((p) => p._id) }, replaced: { $ne: true } }).select("employee docType verified replaced file").lean();
  const by = new Map<string, any[]>();
  for (const d of docs) by.set(String(d.employee), [...(by.get(String(d.employee)) || []), d]);
  const rows = people.map((p) => {
    const c = checklist(by.get(String(p._id)) || []);
    return { _id: p._id, name: p.name, employeeCode: p.employeeCode, designation: p.designation, missing: c.filter((x) => x.status === "MISSING").map((x) => x.label), pending: c.filter((x) => x.status === "PENDING").map((x) => x.label) };
  });
  const gaps = rows.filter((r) => r.missing.length || r.pending.length);
  return { total: people.length, complete: rows.length - gaps.length, missingCount: rows.filter((r) => r.missing.length).length, pendingCount: rows.filter((r) => !r.missing.length && r.pending.length).length, rows: gaps };
}
