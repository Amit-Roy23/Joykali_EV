import { handle, fileFrom } from "@/lib/route";
import { listCompanyDocs, uploadCompanyDoc } from "@/services/companyDocService";

export const GET = handle(async ({ user }) => listCompanyDocs(user));

/** multipart: docType, title?, number?, issuedOn?, validTill? (YYYY-MM-DD), note?, file */
export const POST = handle(async ({ req, user }) => {
  const f = await req.formData();
  const s = (k: string) => String(f.get(k) || "");
  return uploadCompanyDoc(user, { docType: s("docType"), title: s("title"), number: s("number"), issuedOn: s("issuedOn"), validTill: s("validTill"), note: s("note"), file: await fileFrom(f, "file") });
});
