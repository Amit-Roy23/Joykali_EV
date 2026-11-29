"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, ShieldCheck } from "lucide-react";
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

/**
 * First-run setup (handover). Opens only while SETUP_KEY is set in the environment and setup has
 * not been done: erase the demo data (or keep it), enter the company, create the Admin's own login.
 */
export default function SetupPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [step, setStep] = useState<"key" | "form" | "done">("key");
  const [key, setKey] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [wipe, setWipe] = useState(true);
  const [confirmWipe, setConfirmWipe] = useState("");
  const [c, setC] = useState({ name: "Joykali EV Mobility", address: "", city: "", state: "West Bengal", pincode: "", gstin: "", pan: "", phone: "", email: "", website: "https://www.joykaliev.online" });
  const [a, setA] = useState({ name: "", email: "", phone: "", password: "", confirmPassword: "" });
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
      if (d.company) {
        const demoish = /update in settings/i.test(d.company.address || "") || /joykaliev\.in$/i.test(d.company.email || "");
        setC((x) => ({ ...x, ...Object.fromEntries(Object.entries(d.company).filter(([, v]) => v)), ...(demoish ? { gstin: "", pan: "", phone: "", email: "", website: "https://www.joykaliev.online" } : {}) }));
      }
      setStep("form");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await post("/api/setup/complete", { key, wipe, confirmWipe, company: c, admin: a });
      setResult(r);
      setStep("done");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const strong = a.password.length >= 10 && /[A-Za-z]/.test(a.password) && /\d/.test(a.password);
  const totalRecords = Object.values(counts).reduce((s, n) => s + n, 0);

  return (
    <main className="min-h-dvh bg-gradient-to-br from-brand-900 via-brand-800 to-ink-900 px-4 py-8">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <BrandMark className="h-14" />
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white">First-time setup</span>
        </div>
        <div className="rounded-3xl bg-white p-5 shadow-xl sm:p-8">
          {!status ? (
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-600" />
          ) : status.completed && step !== "done" ? (
            <Closed title="Setup is already done" text="The system has been set up. Sign in with the Admin login created during setup." />
          ) : !status.keyConfigured ? (
            <Closed
              title="Setup is not switched on"
              text="Add an environment variable SETUP_KEY (at least 12 characters, keep it secret) in Vercel → Project → Settings → Environment Variables, then redeploy and open this page again."
            />
          ) : step === "key" ? (
            <form onSubmit={checkKey} className="space-y-4">
              <Head icon={KeyRound} title="Enter the setup key" text="This is the SETUP_KEY you added in Vercel. It is needed once, to hand the system over." />
              <div className="space-y-1.5">
                <Label>Setup key</Label>
                <Input id="setup-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
              </div>
              {err && <Err text={err} />}
              <Button type="submit" className="w-full" size="lg" disabled={busy || key.length < 4}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Continue
              </Button>
            </form>
          ) : step === "form" ? (
            <form onSubmit={finish} className="space-y-6">
              <Head icon={ShieldCheck} title="Hand over the system" text="Three things: what to do with the existing data, the company details, and the Admin's own login." />

              <section className="space-y-3">
                <H n={1} t="Existing data" />
                {totalRecords > 0 && (
                  <p className="text-xs text-slate-500">
                    Now in the system: {counts.users} logins, {counts.sales} sales, {counts.vehicles} vehicles, {counts.dealers} dealers, {counts.purchases} purchases, {counts.payrollruns} payroll runs, {counts.vouchers} vouchers.
                  </p>
                )}
                <label className={cn("flex cursor-pointer gap-3 rounded-xl p-3 ring-1", wipe ? "bg-rose-50 ring-rose-300" : "ring-slate-200")}>
                  <input type="radio" checked={wipe} onChange={() => setWipe(true)} className="mt-1" id="opt-wipe" />
                  <span className="text-sm">
                    <b>Start fresh — erase all demo / test data</b> (recommended for handover)
                    <span className="block text-xs text-slate-600">Every sale, vehicle, dealer, employee, payroll, voucher, file and login is deleted. Basic set-up is created again: roles, departments, a General shift, leave types, national holidays, designations, Cash and Bank accounts and the ASM / FSE payout structure.</span>
                  </span>
                </label>
                <label className={cn("flex cursor-pointer gap-3 rounded-xl p-3 ring-1", !wipe ? "bg-brand-50 ring-brand-300" : "ring-slate-200")}>
                  <input type="radio" checked={!wipe} onChange={() => setWipe(false)} className="mt-1" id="opt-keep" />
                  <span className="text-sm">
                    <b>Keep the existing data</b>
                    <span className="block text-xs text-slate-600">Only the company details and the Admin login are updated. Everyone is signed out.</span>
                  </span>
                </label>
                {wipe && (
                  <div className="space-y-1.5">
                    <Label>
                      Type <b>ERASE</b> to confirm — this cannot be undone
                    </Label>
                    <Input id="confirm-wipe" value={confirmWipe} onChange={(e) => setConfirmWipe(e.target.value)} placeholder="ERASE" />
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <H n={2} t="Company (printed on invoices and certificates)" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <F label="Company name" v={c.name} on={(v) => setC({ ...c, name: v })} id="c-name" span />
                  <F label="Address" v={c.address} on={(v) => setC({ ...c, address: v })} id="c-address" span />
                  <F label="City" v={c.city} on={(v) => setC({ ...c, city: v })} id="c-city" />
                  <F label="State" v={c.state} on={(v) => setC({ ...c, state: v })} id="c-state" />
                  <F label="PIN code" v={c.pincode} on={(v) => setC({ ...c, pincode: v.replace(/\D/g, "").slice(0, 6) })} id="c-pin" />
                  <F label="Phone" v={c.phone} on={(v) => setC({ ...c, phone: v })} id="c-phone" />
                  <F label="GSTIN (optional now)" v={c.gstin} on={(v) => setC({ ...c, gstin: v.toUpperCase() })} id="c-gstin" />
                  <F label="PAN (optional now)" v={c.pan} on={(v) => setC({ ...c, pan: v.toUpperCase() })} id="c-pan" />
                  <F label="Email" v={c.email} on={(v) => setC({ ...c, email: v })} id="c-email" type="email" />
                  <F label="Website" v={c.website} on={(v) => setC({ ...c, website: v })} id="c-web" />
                </div>
                <p className="text-xs text-slate-500">All of this can be changed later in Settings.</p>
              </section>

              <section className="space-y-3">
                <H n={3} t="Admin login (the owner's own)" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <F label="Full name" v={a.name} on={(v) => setA({ ...a, name: v })} id="a-name" />
                  <F label="Mobile" v={a.phone} on={(v) => setA({ ...a, phone: v.replace(/[^\d+ ]/g, "") })} id="a-phone" />
                  <F label="Email (used to sign in)" v={a.email} on={(v) => setA({ ...a, email: v })} id="a-email" type="email" span />
                  <F label="Password" v={a.password} on={(v) => setA({ ...a, password: v })} id="a-pass" type="password" />
                  <F label="Password again" v={a.confirmPassword} on={(v) => setA({ ...a, confirmPassword: v })} id="a-pass2" type="password" />
                </div>
                <p className={cn("text-xs", a.password && !strong ? "text-rose-600" : "text-slate-500")}>At least 10 characters, with letters and numbers. Keep it private — the Admin can change everything.</p>
              </section>

              {err && <Err text={err} />}
              <Button type="submit" size="lg" className={cn("w-full", wipe && "bg-rose-600 hover:bg-rose-700")} disabled={busy || (wipe && confirmWipe.trim().toUpperCase() !== "ERASE")} id="setup-go">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {wipe ? "Erase demo data and set up" : "Save and set up"}
              </Button>
            </form>
          ) : (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h1 className="font-display text-2xl font-bold">The system is ready</h1>
              <p className="text-sm text-slate-600">
                {result?.wiped ? "All demo data was erased and the basic set-up was created. " : "The existing data was kept. "}
                Sign in with <b>{result?.adminEmail}</b> (employee ID <b>{result?.adminCode}</b>) and the password you chose.
              </p>
              <div className="rounded-xl bg-amber-50 p-3 text-left text-xs text-amber-900 ring-1 ring-amber-200">
                <b>Now in Vercel:</b> delete <code>SETUP_KEY</code> and <code>NEXT_PUBLIC_DEMO_MODE</code> (this page stays closed anyway), then redeploy.
              </div>
              <a href="/login">
                <Button size="lg" className="w-full" id="go-login">
                  Go to sign in
                </Button>
              </a>
            </div>
          )}
        </div>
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
const H = ({ n, t }: { n: number; t: string }) => (
  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
    <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-xs text-white">{n}</span>
    {t}
  </p>
);
function F({ label, v, on, id, type = "text", span }: { label: string; v: string; on: (v: string) => void; id: string; type?: string; span?: boolean }) {
  return (
    <div className={cn("space-y-1.5", span && "sm:col-span-2")}>
      <Label>{label}</Label>
      <Input id={id} type={type} value={v} onChange={(e) => on(e.target.value)} autoComplete={type === "password" ? "new-password" : "off"} />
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
