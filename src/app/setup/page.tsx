"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, ShieldCheck, UserCog } from "lucide-react";
import { Button, cn } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { BrandMark } from "@/components/layout/BrandMark";

type Status = { keyConfigured: boolean; completed: boolean; needsSetup: boolean };

async function post(url: string, body: any) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error(j.error || `Request failed (${r.status})`);
  return j.data;
}

/** Same rule as the server (lib/passwordRules): shown live while typing. */
function pwProblem(p: string) {
  if (p.length < 10) return "at least 10 characters";
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return "use both letters and numbers";
  if (/joykali@?123/i.test(p)) return "do not reuse the demo password";
  return null;
}

/**
 * First-time setup. Opens only while SETUP_KEY is set in Vercel and setup has not been done:
 *   1. the setup key   2. the Admin's own login and password.
 * All demo / test data is cleared; the Admin then signs in and creates everyone else's login.
 */
export default function SetupPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [step, setStep] = useState<"key" | "admin" | "done">("key");
  const [key, setKey] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [a, setA] = useState({ name: "", phone: "", email: "", password: "", confirmPassword: "" });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    fetch("/api/setup/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setStatus(j.data))
      .catch(() => setStatus({ keyConfigured: false, completed: false, needsSetup: false }));
  }, []);

  const checkKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const d = await post("/api/setup/verify", { key });
      setCounts(d.counts || {});
      setStep("admin");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  // A second tap / Enter while the first request runs must not start a second setup.
  const sending = React.useRef(false);
  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setErr(null);
    try {
      setResult(await post("/api/setup/complete", { key, admin: a }));
      setStep("done");
    } catch (e: any) {
      // finished meanwhile (e.g. by an earlier tap): just go and sign in
      if (/already been done/i.test(e.message)) {
        window.location.href = "/login";
        return;
      }
      setErr(e.message);
      sending.current = false;
    } finally {
      setBusy(false);
    }
  };

  const problem = a.password ? pwProblem(a.password) : null;
  const mismatch = !!a.confirmPassword && a.password !== a.confirmPassword;
  const ready = a.name.trim().length >= 3 && a.email.includes("@") && a.phone.replace(/\D/g, "").length >= 10 && !pwProblem(a.password) && a.password === a.confirmPassword;
  const total = Object.values(counts).reduce((s, n) => s + n, 0);

  return (
    <main className="grid min-h-dvh place-items-center bg-gradient-to-br from-brand-900 via-brand-800 to-ink-900 px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <BrandMark className="h-14" />
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white">First-time setup</span>
        </div>
        <div className="rounded-3xl bg-white p-6 shadow-xl sm:p-8">
          {step !== "done" && status?.needsSetup && (
            <div className="mb-5 flex gap-2">
              {["Setup key", "Admin login"].map((l, i) => (
                <div key={l} className="flex-1">
                  <div className={cn("h-1.5 rounded-full", (step === "key" ? 0 : 1) >= i ? "bg-brand-600" : "bg-slate-200")} />
                  <p className={cn("mt-1 text-[11px] font-semibold", (step === "key" ? 0 : 1) >= i ? "text-brand-700" : "text-slate-400")}>
                    {i + 1}. {l}
                  </p>
                </div>
              ))}
            </div>
          )}
          {!status ? (
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-600" />
          ) : status.completed && step !== "done" ? (
            <Closed title="Setup is already done" text="Sign in with the Admin login created during setup." />
          ) : !status.keyConfigured ? (
            <Closed title="Setup is not switched on" text="Add SETUP_KEY (12 or more characters) in Vercel → Settings → Environment Variables, redeploy, and open this page again." />
          ) : step === "key" ? (
            <form onSubmit={checkKey} className="space-y-4">
              <Head icon={KeyRound} title="Enter the setup key" text="The SETUP_KEY added in Vercel. It is asked for only once." />
              <div className="space-y-1.5">
                <Label>Setup key</Label>
                <Input id="setup-key" type="password" autoComplete="off" autoFocus value={key} onChange={(e) => setKey(e.target.value)} />
              </div>
              {err && <Err text={err} />}
              <Button type="submit" className="w-full" size="lg" disabled={busy || key.trim().length < 4} id="setup-next">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Continue
              </Button>
            </form>
          ) : step === "admin" ? (
            <form onSubmit={finish} className="space-y-4">
              <Head icon={UserCog} title="Create the Admin login" text="The owner's own login. After this, the Admin signs in and adds every other user with their password." />
              <div className="grid gap-3">
                <F label="Full name" id="a-name" v={a.name} on={(v) => setA({ ...a, name: v })} />
                <F label="Mobile number" id="a-phone" v={a.phone} on={(v) => setA({ ...a, phone: v.replace(/[^\d+ ]/g, "") })} inputMode="tel" />
                <F label="Email (used to sign in)" id="a-email" type="email" v={a.email} on={(v) => setA({ ...a, email: v.trim() })} />
                <div className="space-y-1.5">
                  <Label>New password</Label>
                  <div className="relative">
                    <Input id="a-pass" type={show ? "text" : "password"} autoComplete="new-password" value={a.password} onChange={(e) => setA({ ...a, password: e.target.value })} className="pr-10" />
                    <button type="button" className="absolute right-3 top-2.5 text-slate-400" onClick={() => setShow((x) => !x)} aria-label={show ? "Hide password" : "Show password"}>
                      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className={cn("text-xs", problem ? "text-rose-600" : a.password ? "text-emerald-700" : "text-slate-500")}>{problem ? `Password: ${problem}` : a.password ? "Strong enough" : "At least 10 characters, letters and numbers"}</p>
                </div>
                <div className="space-y-1.5">
                  <Label>Password again</Label>
                  <Input id="a-pass2" type={show ? "text" : "password"} autoComplete="new-password" value={a.confirmPassword} onChange={(e) => setA({ ...a, confirmPassword: e.target.value })} />
                  {mismatch && <p className="text-xs text-rose-600">The two passwords do not match</p>}
                </div>
              </div>
              <div className="flex gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  All demo / test data will be cleared{total ? ` (${counts.users} logins, ${counts.sales} sales, ${counts.vehicles} vehicles, ${counts.dealers} dealers …)` : ""}. Roles, departments, leave types, a General shift, Cash and Bank accounts and the ASM / FSE payout structure are set up fresh.
                </span>
              </div>
              {err && <Err text={err} />}
              <Button type="submit" size="lg" className="w-full" disabled={busy || !ready} id="setup-go">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Clear demo data and create Admin
              </Button>
              <button type="button" className="w-full text-center text-xs text-slate-500" onClick={() => (setStep("key"), setErr(null))}>
                ← Back
              </button>
            </form>
          ) : (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h1 className="font-display text-2xl font-bold">Ready</h1>
              <p className="text-sm text-slate-600">
                Demo data cleared. Sign in as <b>{result?.adminEmail}</b> with your new password.
              </p>
              <ol className="space-y-1 rounded-xl bg-slate-50 p-3 text-left text-xs text-slate-700">
                <li>1. Settings — company address, GSTIN, PAN, phone (printed on invoices).</li>
                <li>2. Employees — add each person with their login password.</li>
                <li>3. Warehouses, models, suppliers, territories, dealers — then start working.</li>
              </ol>
              <a href="/login">
                <Button size="lg" className="w-full" id="go-login">
                  Go to sign in
                </Button>
              </a>
            </div>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-white/60">After setup this page closes for good.</p>
      </div>
    </main>
  );
}

function Head({ icon: Icon, title, text }: { icon: any; title: string; text: string }) {
  return (
    <div className="flex gap-3">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500">{text}</p>
      </div>
    </div>
  );
}
function F({ label, v, on, id, type = "text", inputMode }: { label: string; v: string; on: (v: string) => void; id: string; type?: string; inputMode?: any }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input id={id} type={type} inputMode={inputMode} value={v} onChange={(e) => on(e.target.value)} autoComplete="off" />
    </div>
  );
}
const Err = ({ text }: { text: string }) => (
  <p className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {text}
  </p>
);
function Closed({ title, text }: { title: string; text: string }) {
  return (
    <div className="space-y-3 text-center">
      <ShieldCheck className="mx-auto h-10 w-10 text-brand-600" />
      <h1 className="font-display text-xl font-bold">{title}</h1>
      <p className="text-sm text-slate-600">{text}</p>
      <a href="/login">
        <Button className="mt-2">Go to sign in</Button>
      </a>
    </div>
  );
}
