import { handle } from "@/lib/route";
import { recordSupplierPayment, supplierPaymentRegister } from "@/services/supplierService";

/** Payments made to suppliers. ?from=&to=&supplierId= */
export const GET = handle(async ({ req }) => {
  const p = req.nextUrl.searchParams;
  return supplierPaymentRegister({ from: p.get("from") || undefined, to: p.get("to") || undefined, supplierId: p.get("supplierId") || undefined });
}, "accounts.view");

/** Record a payment to a supplier: { supplierId, amountRupees, date, accountId, mode, utr, purchaseId?, narration? } */
export const POST = handle(async ({ req, user }) => recordSupplierPayment(user, await req.json()), "accounts.manage", "Failed to record the payment");
