import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Purchase } from "@/models/Purchase";
import { Vehicle } from "@/models/Vehicle";
import { handle } from "@/lib/route";
import { logAudit } from "@/lib/audit";
import { deletePurchaseEntry, RecordError } from "@/services/masterDataService";
import {
  authenticateAndAuthorize,
  jsonResponse,
  errorResponse,
} from "@/lib/apiHelper";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req, "purchase.view");
    if (auth.error) return auth.error;

    const { id } = await params;
    const purchase = await Purchase.findById(id)
      .populate("supplier")
      .populate("lineItems.model")
      .populate("lineItems.item", "name code category unit serialTracked")
      .populate("lineItems.warehouse", "name code")
      .populate("warehouse", "name code")
      .populate("createdBy", "name employeeCode")
      .lean();

    if (!purchase) return errorResponse("Purchase not found", 404);

    const vehicles = await Vehicle.find({ purchase: purchase._id })
      .populate("model")
      .lean();

    return jsonResponse({
      purchase,
      vehicles,
    });
  } catch (error: any) {
    return errorResponse(error.message || "Failed to fetch purchase details", 500);
  }
}


/** Correct the supplier invoice number / notes (amounts and stock are changed by removing and re-entering). */
export const PATCH = handle(async ({ req, user, params }) => {
  const b = await req.json();
  const p: any = await Purchase.findById(params.id);
  if (!p) throw new RecordError("Purchase not found", 404);
  const before = { invoiceNumber: p.invoiceNumber, notes: p.notes };
  if (b.invoiceNumber !== undefined) {
    if (!String(b.invoiceNumber).trim()) throw new RecordError("Enter the supplier invoice number");
    p.invoiceNumber = String(b.invoiceNumber).trim();
  }
  if (b.notes !== undefined) p.notes = String(b.notes).trim();
  await p.save();
  await logAudit({ user, action: "UPDATE", resource: "PURCHASE", resourceId: params.id, before, after: { invoiceNumber: p.invoiceNumber, notes: p.notes } });
  return p;
}, "purchase.manage");

/** Remove a purchase entered by mistake: { reason } — only while nothing from it has been used. */
export const DELETE = handle(async ({ req, user, params }) => {
  const b = await req.json().catch(() => ({}));
  return deletePurchaseEntry(user, params.id, b.reason);
}, "purchase.manage");
