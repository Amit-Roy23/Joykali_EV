import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { VehicleModel } from "@/models/VehicleModel";
import {
  authenticateAndAuthorize,
  jsonResponse,
  errorResponse,
} from "@/lib/apiHelper";
import { VehicleModelSchema } from "@/validators";
import { rupeesToPaise } from "@/lib/money";
import { logAudit } from "@/lib/audit";
import mongoose from "mongoose";
import { masterAddRight, notifyAddedFromPurchase } from "@/lib/masterFromPurchase";

export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req);
    if (auth.error) return auth.error;

    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const activeOnly = searchParams.get("activeOnly") === "true";

    const query: any = {};
    if (category) query.category = category;
    if (activeOnly) query.isActive = true;

    const models = await VehicleModel.find(query).sort({ name: 1, variant: 1 }).lean();
    return jsonResponse(models);
  } catch (error: any) {
    return errorResponse(error.message || "Failed to fetch vehicle models", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req);
    if (auth.error) return auth.error;
    // stock rights, or anyone entering a purchase (Admin / Business Head are then told)
    const right = await masterAddRight(auth.user);
    if (!right) return errorResponse("Not allowed", 403);

    const body = await req.json();
    const parseResult = VehicleModelSchema.safeParse(body);
    if (!parseResult.success) {
      return errorResponse(parseResult.error.errors[0].message, 400);
    }

    const data = parseResult.data;

    // same name and variant in any letter case is the same model
    const exact = (x: string) => new RegExp(`^${x.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
    const existing = await VehicleModel.findOne({ name: exact(data.name), variant: exact(data.variant) });
    if (existing) {
      return errorResponse(`${existing.name} ${existing.variant} already exists — choose it from the list`, 409);
    }

    let warranty: any;
    if (body.warranty !== undefined) {
      const { normaliseWarranty } = await import("@/services/warrantyService");
      try {
        warranty = normaliseWarranty(body.warranty);
      } catch (e: any) {
        return errorResponse(e.message, 400);
      }
    }
    const model = await VehicleModel.create({
      warranty,
      name: data.name.trim(),
      variant: data.variant.trim(),
      category: data.category,
      batteryType: data.batteryType.trim(),
      rangeKm: data.rangeKm,
      purchasePrice: rupeesToPaise(data.purchasePrice),
      sellingPrice: rupeesToPaise(data.sellingPrice),
      gstRate: data.gstRate ?? 5,
      hsnCode: data.hsnCode || "870380",
      isActive: data.isActive ?? true,
      createdBy: new mongoose.Types.ObjectId(auth.user.userId),
    });

    await logAudit({
      user: auth.user,
      action: "CREATE",
      resource: "VEHICLE",
      resourceId: String(model._id),
      after: { name: model.name, variant: model.variant },
    });

    if (right === "PURCHASE") await notifyAddedFromPurchase(auth.user, `model “${model.name} ${model.variant}”`, "/inventory/models");
    return jsonResponse(model, undefined, 201);
  } catch (error: any) {
    return errorResponse(error.message || "Failed to create vehicle model", 500);
  }
}

