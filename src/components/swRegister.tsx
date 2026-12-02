"use client";

import { useEffect } from "react";
import { isStaleAppError, reloadOnceForNewVersion } from "@/lib/staleApp";

/**
 * Registers the service worker (production only) — offline screen + fast start; needed for the
 * Android app. Also: when the site was updated while this page was open, load the new version
 * instead of showing an error.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    const onError = (ev: ErrorEvent) => {
      if (isStaleAppError(ev.error || ev.message)) reloadOnceForNewVersion();
    };
    const onRejection = (ev: PromiseRejectionEvent) => {
      if (isStaleAppError(ev.reason)) reloadOnceForNewVersion();
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    }
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
