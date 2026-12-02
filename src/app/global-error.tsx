"use client";

import { useEffect } from "react";
import { isStaleAppError, reloadOnceForNewVersion } from "@/lib/staleApp";

/** Last-resort screen (the whole layout failed): reload to the latest version instead of a blank page. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    if (isStaleAppError(error)) reloadOnceForNewVersion();
  }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f1f5f9", color: "#0f172a" }}>
        <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          <div style={{ maxWidth: 360 }}>
            <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>Joykali EV — please reload</h1>
            <p style={{ fontSize: 14, color: "#475569", margin: "0 0 20px" }}>The app was updated or a screen failed to load. Reload to open the latest version.</p>
            <button
              onClick={() => window.location.reload()}
              style={{ background: "#0d47a1", color: "#fff", border: 0, borderRadius: 12, padding: "12px 24px", fontSize: 15, fontWeight: 600 }}
            >
              Reload
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
