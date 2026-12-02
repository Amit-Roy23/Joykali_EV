/**
 * After a new deployment, a page left open (or an app restored on a phone) still runs the old
 * version, whose code files no longer exist on the server. The next screen it opens fails with a
 * "ChunkLoadError". The fix is to load the new version: reload once (at most once a minute, so a
 * real error can never cause a reload loop).
 */
export function isStaleAppError(e: unknown) {
  const s = String((e as any)?.name || "") + " " + String((e as any)?.message || e || "");
  return /ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(s);
}

export function reloadOnceForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem("jk-reloaded-at") || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem("jk-reloaded-at", String(Date.now()));
  } catch {
    // storage blocked: still reload once
  }
  window.location.reload();
  return true;
}
