import { handle } from "@/lib/route";
import { createDocType, listDocTypes } from "@/services/docTypeService";

/** ?scope=COMPANY|PARTNER|EMPLOYEE — built-in and added document types. */
export const GET = handle(async ({ req, user }) => listDocTypes(user, new URL(req.url).searchParams.get("scope") || ""));

/** { scope, name, hasNumber?, hasExpiry?, multiple?, required? } */
export const POST = handle(async ({ req, user }) => {
  const b = await req.json();
  return createDocType(user, String(b.scope || ""), b);
});
