import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Supplier } from "@/models/Supplier";
import {
  authenticateAndAuthorize,
  jsonResponse,
  errorResponse,
} from "@/lib/apiHelper";

export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req);
    if (auth.error) return auth.error;

    const all = new URL(req.url).searchParams.get("all");
    const suppliers = await Supplier.find(all ? {} : { isActive: true }).sort({ name: 1 }).lean();
    return jsonResponse(suppliers);
  } catch (error: any) {
    return errorResponse(error.message || "Failed to fetch suppliers", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req, "purchase.manage");
    if (auth.error) return auth.error;
    const { saveSupplier } = await import("@/services/masterDataService");
    return jsonResponse(await saveSupplier(auth.user, await req.json()), undefined, 201);
  } catch (error: any) {
    return errorResponse(error.message || "Failed to create supplier", error.status || 500);
  }
}
