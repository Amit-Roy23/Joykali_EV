import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { authenticateAndAuthorize, jsonResponse } from "@/lib/apiHelper";
import { AuditLog } from "@/models/AuditLog";

/**
 * A screen failed on someone's phone: keep the reason so the Admin can see it under
 * Settings → Audit log (action APP_ERROR). Only signed-in users; at most 20 a day per person.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDatabase();
    const { user } = await authenticateAndAuthorize(req);
    if (!user) return jsonResponse({ kept: false });
    const since = new Date(Date.now() - 86400000);
    if ((await AuditLog.countDocuments({ action: "APP_ERROR", user: user.userId, timestamp: { $gte: since } })) >= 20) return jsonResponse({ kept: false });
    const b = await req.json().catch(() => ({}));
    const cut = (v: unknown, n: number) => String(v ?? "").slice(0, n);
    await AuditLog.create({
      user: user.userId,
      userName: user.name,
      userEmail: user.email,
      action: "APP_ERROR",
      resource: "APP",
      after: {
        screen: cut(b.path, 200),
        error: cut(b.message, 400),
        where: cut(b.stack, 600),
        translated: !!b.translated,
        role: user.role,
      },
      userAgent: cut(req.headers.get("user-agent"), 200),
    });
    return jsonResponse({ kept: true });
  } catch {
    return jsonResponse({ kept: false });
  }
}
