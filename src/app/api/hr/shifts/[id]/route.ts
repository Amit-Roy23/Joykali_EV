import { handle } from "@/lib/route";
import { upsertShift } from "@/services/hrService";

export const PUT = handle(async ({ req, user, params }) => {
  const b = await req.json();
  const offs = Array.isArray(b.weeklyOffs) ? b.weeklyOffs : String(b.weeklyOffs ?? "0").split(",").filter((x: string) => x !== "");
  return upsertShift(user, { ...b, id: params.id, weeklyOffs: offs.map(Number), isDefault: b.isDefault === true || b.isDefault === "true" });
}, "hr.manage");
