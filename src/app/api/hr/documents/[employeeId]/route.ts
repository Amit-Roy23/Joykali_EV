import { handle, fileFrom } from "@/lib/route";
import { listEmployeeDocs, uploadEmployeeDoc } from "@/services/employeeDocService";

/** The employee's current papers, replaced copies, and the photo / Aadhaar / PAN / appointment letter checklist. */
export const GET = handle(async ({ user, params }) => listEmployeeDocs(user, params.employeeId), "hr.self");

/** multipart: docType, number?, title?, file (PDF / JPG / PNG / WebP ≤ 4 MB) */
export const POST = handle(async ({ req, user, params }) => {
  const f = await req.formData();
  return uploadEmployeeDoc(user, params.employeeId, { docType: String(f.get("docType") || ""), number: String(f.get("number") || ""), title: String(f.get("title") || ""), file: await fileFrom(f, "file") });
}, "hr.self");
