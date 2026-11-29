import { timingSafeEqual, createHash } from "crypto";
import { connectToDatabase } from "./db";
import { Setting } from "@/models/Setting";

/**
 * First-run state. The handover flow: the owner adds SETUP_KEY in Vercel → the site sends everyone to
 * /setup until it is completed once → demo data can be erased, the company and the Admin are set →
 * the setup page closes for good (Setting.setupCompletedAt) and every older session is ended.
 */
let cache: { at: number; completed: boolean; sessionsValidAfter: number } | null = null;

export function setupKeyConfigured() {
  return (process.env.SETUP_KEY || "").trim().length >= 12;
}

/** Constant-time comparison of the typed key with SETUP_KEY. */
export function setupKeyMatches(input: unknown) {
  const want = (process.env.SETUP_KEY || "").trim();
  if (want.length < 12 || typeof input !== "string") return false;
  const a = createHash("sha256").update(input.trim()).digest();
  const b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}

export async function setupState(fresh = false) {
  // Cached only once setup is done (the state no longer changes then). Before that every
  // request reads it fresh — each route has its own copy of this module, so a cache cleared
  // in the setup route would not reach the others.
  if (!fresh && cache?.completed && Date.now() - cache.at < 30_000) return cache;
  await connectToDatabase();
  const s: any = await Setting.findOne().select("setupCompletedAt sessionsValidAfter").lean();
  cache = { at: Date.now(), completed: !!s?.setupCompletedAt, sessionsValidAfter: s?.sessionsValidAfter ? new Date(s.sessionsValidAfter).getTime() : 0 };
  return cache;
}

export function clearSetupCache() {
  cache = null;
}

/** The site must go through /setup first: a key is configured and setup has not been done. */
export async function needsSetup() {
  if (!setupKeyConfigured()) return false;
  try {
    return !(await setupState()).completed;
  } catch {
    return false;
  }
}

/** A token issued before the last setup belongs to an erased / reset system. iat is in seconds. */
export async function tokenStillValid(iat?: number) {
  try {
    const st = await setupState();
    if (!st.sessionsValidAfter) return true;
    // sessionsValidAfter is on a whole second, after setup finished: a token issued at or after it is new
    return !!iat && iat * 1000 >= st.sessionsValidAfter;
  } catch {
    return true;
  }
}
