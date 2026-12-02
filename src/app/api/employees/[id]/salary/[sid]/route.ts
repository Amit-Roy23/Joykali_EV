import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { authenticateAndAuthorize, failure, jsonResponse } from "@/lib/apiHelper";
import { updateRevision, withdrawRevision } from "@/services/salaryService";

type Ctx = { params: Promise<{ id: string; sid: string }> };

/** Correct a revision still awaiting approval (approvals start again). */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req, "salary.manage");
    if (auth.error) return auth.error;
    const { id, sid } = await params;
    const b = await req.json();
    const doc = await updateRevision(
      id,
      sid,
      { mode: b.mode, amountRupees: b.amount, flags: b.flags, effectiveMonth: b.effectiveMonth, reason: b.reason, bankDetails: b.bankDetails, pan: b.pan },
      auth.user
    );
    return jsonResponse(doc);
  } catch (e) {
    return failure(e, "Failed to update revision");
  }
}

/** Withdraw a revision still awaiting approval. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req, "salary.manage");
    if (auth.error) return auth.error;
    const { id, sid } = await params;
    const reason = req.nextUrl.searchParams.get("reason") || "";
    return jsonResponse(await withdrawRevision(id, sid, reason, auth.user));
  } catch (e) {
    return failure(e, "Failed to withdraw revision");
  }
}
