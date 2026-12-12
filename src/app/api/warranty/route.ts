import { handle } from "@/lib/route";
import { listWarranties, WarrantyFilter } from "@/services/warrantyService";
import { hasPermission } from "@/lib/rbac";

/** Warranty register. ?filter=active|expiring|expired|void|all &q= &days= */
export const GET = handle(async ({ req, user }) => {
  const p = req.nextUrl.searchParams;
  const out = await listWarranties(user, { q: p.get("q") || undefined, filter: (p.get("filter") as WarrantyFilter) || "active", days: Number(p.get("days")) || undefined });
  return { ...out, canManage: await hasPermission(user.role, "warranty.manage") };
}, "warranty.view");
