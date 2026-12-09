import { timingSafeEqual, createHash } from "crypto";
import { connectToDatabase } from "./db";
import { Setting } from "@/models/Setting";
import { SystemState } from "@/models/SystemState";
import { forget } from "./memo";

/**
 * First-run state. The handover flow: the owner adds SETUP_KEY in Vercel → the site sends everyone to
 * /setup until it is completed once → demo data can be erased, the company and the Admin are set →
 * the setup page closes for good (Setting.setupCompletedAt) and every older session is ended.
 */
type SetupCache = { at: number; completed: boolean; sessionsValidAfter: number };
declare global {
  // eslint-disable-next-line no-var
  var __jkSetup: { v: SetupCache | null } | undefined;
}
// Shared by every route of this server process (each route bundle has its own copy of this module).
const holder = (globalThis.__jkSetup ||= { v: null });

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
  // Read on every request (it guards each session), so it is kept in memory: 60 s once setup is
  // done (it no longer changes then), 5 s before that. The setup route reads it fresh and clears it.
  const cache = holder.v;
  if (!fresh && cache && Date.now() - cache.at < (cache.completed ? 60_000 : 5_000)) return cache;
  await connectToDatabase();
  // The setup record lives in a collection the erase never touches; older systems kept it on Setting.
  const [st, s]: any[] = await Promise.all([
    SystemState.findById("setup").lean(),
    Setting.findOne({ setupCompletedAt: { $ne: null } }).select("setupCompletedAt sessionsValidAfter").lean(),
  ]);
  const marked = st?.status === "DONE" || !!s?.setupCompletedAt;
  // A system with no active Admin is not set up, whatever the mark says (e.g. a setup that two
  // clicks ran twice at once: one marked it done, the other erased the Admin). Then setup opens
  // again — still behind the setup key.
  const { User } = await import("@/models/User");
  const hasAdmin = marked ? !!(await User.exists({ role: "ADMIN", status: "ACTIVE" })) : false;
  const done = marked && hasAdmin;
  if (done) await dropDuplicateSettings();
  const after = st?.sessionsValidAfter || s?.sessionsValidAfter;
  holder.v = { at: Date.now(), completed: done, sessionsValidAfter: after ? new Date(after).getTime() : 0 };
  return holder.v;
}

/**
 * The same clash could leave two company-settings records; the app must read one. Keep the one that
 * carries the setup mark (else the newest) and remove the others.
 */
async function dropDuplicateSettings() {
  try {
    const all: any[] = await Setting.find().select("_id setupCompletedAt updatedAt").sort({ updatedAt: -1 }).lean();
    if (all.length < 2) return;
    const keep = all.find((x) => x.setupCompletedAt) || all[0];
    await Setting.deleteMany({ _id: { $in: all.filter((x) => String(x._id) !== String(keep._id)).map((x) => x._id) } });
  } catch {
    // never block a request over this
  }
}

export function clearSetupCache() {
  holder.v = null;
  // setup rewrites the role matrix, cash boxes and logins: drop every cached value
  forget("");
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

/**
 * A token issued before the last setup belongs to an erased / reset system. iat is in seconds.
 * Tokens from the very second setup started are accepted only if their login still exists
 * (the erase removed every older login; the new Admin is the only one left).
 */
export async function tokenStillValid(iat?: number, userId?: string) {
  try {
    const st = await setupState();
    if (!st.sessionsValidAfter) return true;
    if (!iat) return false;
    const t = iat * 1000;
    if (t < st.sessionsValidAfter) return false;
    if (t < st.sessionsValidAfter + 1000) {
      if (!userId) return false;
      const { User } = await import("@/models/User");
      return !!(await User.exists({ _id: userId, status: "ACTIVE" }).catch(() => null));
    }
    return true;
  } catch {
    return true;
  }
}
