/**
 * One password rule for every login the system creates (setup Admin, staff, partner logins, resets).
 * Returns what is wrong, or null when the password is acceptable.
 */
const DEMO = /joykali@?123/i;

export function passwordProblem(pw: unknown, min = 8): string | null {
  const p = String(pw ?? "");
  if (p.length < min) return `at least ${min} characters`;
  if (p.length > 72) return "72 characters at most";
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return "use both letters and numbers";
  // the demo seed (its own process) sets ALLOW_DEMO_PASSWORD; the live app never does
  if (DEMO.test(p) && process.env.ALLOW_DEMO_PASSWORD !== "1") return "do not reuse the demo password";
  if (/^(.)\1+$/.test(p)) return "too easy to guess";
  return null;
}
