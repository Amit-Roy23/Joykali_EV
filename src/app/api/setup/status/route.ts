import { NextResponse } from "next/server";
import { setupStatus } from "@/services/setupService";

export const dynamic = "force-dynamic";

/** Public: is the first-run setup waiting? (Says nothing about the key itself.) */
export async function GET() {
  return NextResponse.json({ success: true, data: await setupStatus() }, { headers: { "Cache-Control": "no-store" } });
}
