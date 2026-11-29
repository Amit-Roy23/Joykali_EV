import React from "react";
import { redirect } from "next/navigation";
import { needsSetup } from "@/lib/setupState";

export const dynamic = "force-dynamic";

/** Until the first-run setup is done, the sign-in page sends everyone to /setup. */
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  if (await needsSetup()) redirect("/setup");
  return <>{children}</>;
}
