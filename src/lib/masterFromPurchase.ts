import { JWTPayload } from "@/types";
import { hasPermission } from "@/lib/rbac";

/**
 * New items / vehicle models are normally added by people with stock rights (inventory.manage). A
 * purchase entry often brings something new, so whoever may enter a purchase can add it from the
 * purchase screen too; Admin and the Business Head are then told, to check its selling rate.
 * Returns "STOCK" (normal), "PURCHASE" (allowed through purchase entry) or null (not allowed).
 */
export async function masterAddRight(user: JWTPayload): Promise<"STOCK" | "PURCHASE" | null> {
  if (await hasPermission(user.role, "inventory.manage")) return "STOCK";
  if ((await hasPermission(user.role, "purchase.create")) || (await hasPermission(user.role, "purchase.manage"))) return "PURCHASE";
  return null;
}

/** Tell Admin / Business Head that a new item or model was added during a purchase entry. */
export async function notifyAddedFromPurchase(user: JWTPayload, what: string, href: string) {
  try {
    const { notifyRoles } = await import("@/services/notificationService");
    await notifyRoles(["ADMIN", "BUSINESS_HEAD"], { kind: "stock", title: `New ${what} added during a purchase entry`, body: `by ${user.name} — check its selling / dealer rate`, href } as any, user.userId);
  } catch (e) {
    console.error("notify added from purchase failed", e);
  }
}
