import { handle } from "@/lib/route";
import { quotationOptions } from "@/services/quotationService";

/** Models, items, dealers / distributors and defaults for the quotation form. */
export const GET = handle(async ({ user }) => quotationOptions(user));
