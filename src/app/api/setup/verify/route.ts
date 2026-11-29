import { NextRequest } from "next/server";
import { checkRateLimit, errorResponse, failure, jsonResponse } from "@/lib/apiHelper";
import { verifyKey } from "@/services/setupService";

export const dynamic = "force-dynamic";

const ip = (req: NextRequest) => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";

/** { key } → current company details for the form. 5 tries per 15 minutes per address. */
export async function POST(req: NextRequest) {
  try {
    if (!checkRateLimit(`setup:${ip(req)}`, 5, 15 * 60 * 1000)) return errorResponse("Too many tries — wait 15 minutes", 429);
    const { key } = await req.json();
    return jsonResponse(await verifyKey(key));
  } catch (e) {
    return failure(e, "Setup check failed");
  }
}
