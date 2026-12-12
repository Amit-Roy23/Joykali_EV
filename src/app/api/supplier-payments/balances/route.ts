import { handle } from "@/lib/route";
import { supplierBalances } from "@/services/supplierService";

/** Every supplier: billed, paid, credit notes, owed now, advance. */
export const GET = handle(async () => supplierBalances(), "accounts.view");
