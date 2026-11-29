import { handle } from "@/lib/route";
import { Supplier } from "@/models/Supplier";
import { saveSupplier, RecordError } from "@/services/masterDataService";

export const GET = handle(async ({ params }) => {
  const s = await Supplier.findById(params.id).lean().catch(() => null);
  if (!s) throw new RecordError("Supplier not found", 404);
  return s;
}, "purchase.view");
export const PUT = handle(async ({ req, user, params }) => saveSupplier(user, await req.json(), params.id));
