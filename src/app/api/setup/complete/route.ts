import { NextRequest } from "next/server";
import { checkRateLimit, errorResponse, failure, jsonResponse } from "@/lib/apiHelper";
import { completeSetup } from "@/services/setupService";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ip = (req: NextRequest) => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";

/** Runs the first-run setup once: optional erase, company, Admin. Then the setup page closes for good. */
export async function POST(req: NextRequest) {
  try {
    if (!checkRateLimit(`setup-complete:${ip(req)}`, 10, 15 * 60 * 1000)) return errorResponse("Too many tries — wait 15 minutes", 429);
    return jsonResponse(await completeSetup(await req.json()));
  } catch (e) {
    return failure(e, "Setup failed");
  }
}
