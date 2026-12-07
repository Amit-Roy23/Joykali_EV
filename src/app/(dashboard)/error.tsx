"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isStaleAppError, reloadOnceForNewVersion } from "@/lib/staleApp";

/** Shown inside the app when a screen fails, instead of a blank "Application error". */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [reloading, setReloading] = useState(false);
  useEffect(() => {
    console.error(error);
    if (isStaleAppError(error)) {
      setReloading(reloadOnceForNewVersion());
      return;
    }
    // keep the real reason for the Admin (Settings → Audit log, "APP_ERROR")
    try {
      fetch("/api/client-error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: window.location.pathname + window.location.hash,
          message: `${error?.name || "Error"}: ${error?.message || ""}${error?.digest ? ` (ref ${error.digest})` : ""}`,
          stack: String(error?.stack || "").split("\n").slice(0, 6).join("\n"),
          translated: /translated/.test(document.documentElement.className) || !!document.querySelector("html[lang]:not([lang^=en])"),
        }),
      }).catch(() => {});
    } catch {}
  }, [error]);
  if (reloading) return <p className="py-20 text-center text-sm text-slate-500">Loading the latest version…</p>;
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-100">
        <AlertTriangle className="h-7 w-7" />
      </div>
      <h1 className="font-display text-xl font-bold text-slate-900">This screen could not open</h1>
      <p className="mt-2 text-sm text-slate-500">Reload to get the latest version of the app. If it happens again, note what you clicked and tell the Admin.</p>
      <p className="mt-2 break-all font-mono text-[11px] text-slate-400" translate="no">
        {(error?.message || "Unknown error").slice(0, 140)}
        {error?.digest ? ` · ref ${error.digest}` : ""}
      </p>
      <p className="mt-2 text-xs text-slate-500">The problem has been recorded for the Admin.</p>
      <div className="mt-6 flex gap-2">
        <Button onClick={() => window.location.reload()}>
          <RefreshCw className="h-4 w-4" /> Reload
        </Button>
        <Button variant="outline" onClick={() => reset()}>
          Try again
        </Button>
        <Button variant="ghost" onClick={() => (window.location.href = "/")}>
          Dashboard
        </Button>
      </div>
    </div>
  );
}
