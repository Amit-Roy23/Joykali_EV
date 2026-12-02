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
    if (isStaleAppError(error)) setReloading(reloadOnceForNewVersion());
  }, [error]);
  if (reloading) return <p className="py-20 text-center text-sm text-slate-500">Loading the latest version…</p>;
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-100">
        <AlertTriangle className="h-7 w-7" />
      </div>
      <h1 className="font-display text-xl font-bold text-slate-900">This screen could not open</h1>
      <p className="mt-2 text-sm text-slate-500">Reload to get the latest version of the app. If it happens again, note what you clicked and tell the Admin.</p>
      {error?.digest && <p className="mt-2 font-mono text-[11px] text-slate-400">Ref {error.digest}</p>}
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
