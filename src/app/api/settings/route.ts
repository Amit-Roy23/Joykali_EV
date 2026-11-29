import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Setting } from "@/models/Setting";
import {
  authenticateAndAuthorize,
  jsonResponse,
  errorResponse,
} from "@/lib/apiHelper";
import { logAudit } from "@/lib/audit";
import mongoose from "mongoose";

export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req);
    if (auth.error) return auth.error;

    let setting: any = await Setting.findOne().lean();
    if (!setting) {
      const created = await Setting.create({
        companyName: "Joykali EV Mobility",
        address: "NH-34, EV Hub, Barasat",
        city: "Kolkata",
        state: "West Bengal",
        pincode: "700124",
        gstin: "19AAACJ1234F1Z5",
        pan: "AAACJ1234F",
        phone: "+91 98765 43210",
        email: "contact@joykaliev.in",
      });
      setting = created.toObject();
    }

    return jsonResponse(setting);
  } catch (error: any) {
    return errorResponse(error.message || "Failed to fetch settings", 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req, "settings.manage");
    if (auth.error) return auth.error;

    const body = await req.json();
    // Never settable from here: the first-run setup state and system fields.
    for (const k of ["_id", "__v", "createdAt", "updatedAt", "updatedBy", "setupCompletedAt", "setupByName", "sessionsValidAfter"]) delete body[k];
    if (body.gstin !== undefined && body.gstin !== "") {
      body.gstin = String(body.gstin).toUpperCase().trim();
      if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(body.gstin)) return errorResponse("GSTIN does not look right (15 characters, e.g. 19ABCDE1234F1Z5)", 400);
      body.stateCode = body.gstin.slice(0, 2); // the GST state code is the first two GSTIN digits
    }
    if (body.pan !== undefined && body.pan !== "") {
      body.pan = String(body.pan).toUpperCase().trim();
      if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(body.pan)) return errorResponse("PAN does not look right (e.g. ABCDE1234F)", 400);
    }
    if (body.pincode !== undefined && body.pincode !== "" && !/^\d{6}$/.test(String(body.pincode))) return errorResponse("PIN code must be 6 digits", 400);
    if (body.companyName !== undefined && !String(body.companyName).trim()) return errorResponse("Company name cannot be empty", 400);

    const setting = await Setting.findOneAndUpdate(
      {},
      {
        ...body,
        updatedBy: new mongoose.Types.ObjectId(auth.user.userId),
      },
      { upsert: true, new: true }
    );

    await logAudit({
      user: auth.user,
      action: "UPDATE",
      resource: "SETTINGS",
      resourceId: String(setting._id),
      after: body,
    });

    return jsonResponse(setting);
  } catch (error: any) {
    return errorResponse(error.message || "Failed to update settings", error.status || 500);
  }
}

