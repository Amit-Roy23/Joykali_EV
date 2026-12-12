import { handle } from "@/lib/route";
import { supplierStatement } from "@/services/supplierService";

/** A supplier's account: bills, payments, credit notes and the running balance. ?from=&to= */
export const GET = handle(async ({ req, params }) => {
  const p = req.nextUrl.searchParams;
  return supplierStatement(params.id, p.get("from") || undefined, p.get("to") || undefined);
}, "accounts.view");
