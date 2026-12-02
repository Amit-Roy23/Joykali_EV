"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Calculator, Loader2, TrendingUp } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { useSession } from "@/components/layout/session";
import { ApprovalPanel, api, dt, Notice, rupees } from "@/components/workflow";

const monthLabel = (d: string | Date) =>
  new Date(d).toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

function Breakup({ b }: { b: any }) {
  const rows: Array<[string, number, string?]> = b.lines?.length
    ? b.lines.map((l: any) => [l.name, l.amount])
    : [
        ["Basic", b.basic],
        ["HRA", b.hra],
        ["Conveyance", b.conveyance],
        ["Special allowance", b.otherAllowances],
      ];
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl bg-slate-50 p-3">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Earnings / month</p>
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between text-xs">
            <span className="text-slate-500">{k}</span>
            <span className="tabular">{rupees(v)}</span>
          </div>
        ))}
        <div className="mt-1 flex justify-between border-t border-slate-200 pt-1 text-sm font-semibold">
          <span>Gross</span>
          <span className="tabular">{rupees(b.gross)}</span>
        </div>
      </div>
      <div className="rounded-xl bg-slate-50 p-3">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Employee deductions</p>
        {(
          [
            ["Provident fund (PF)", b.employee.pf],
            ["ESI", b.employee.esi],
            ["Professional tax (WB)", b.employee.professionalTax],
            ...(b.deductionLines || []).map((l: any) => [l.name, l.amount]),
          ] as Array<[string, number]>
        )
          .filter(([, v]) => v > 0)
          .map(([k, v]) => (
          <div key={k as string} className="flex justify-between text-xs">
            <span className="text-slate-500">{k}</span>
            <span className="tabular">{rupees(v as number)}</span>
          </div>
        ))}
        <div className="mt-1 flex justify-between border-t border-slate-200 pt-1 text-sm font-semibold text-emerald-700">
          <span>Take-home</span>
          <span className="tabular">{rupees(b.netTakeHome)}</span>
        </div>
      </div>
      <div className="rounded-xl bg-ink-900 p-3 text-white">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Cost to company</p>
        {b.employer.pf > 0 ? (
          <>
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">Employer PF{b.employer.eps != null ? ` (EPS ${rupees(b.employer.eps)})` : ""}</span>
              <span className="tabular">{rupees(b.employer.pf)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">EDLI + PF admin</span>
              <span className="tabular">{rupees((b.employer.edli || 0) + (b.employer.pfAdmin || 0))}</span>
            </div>
          </>
        ) : (
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">PF</span>
            <span className="text-slate-400">not applied</span>
          </div>
        )}
        {b.employer.esi > 0 ? (
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">Employer ESI</span>
            <span className="tabular">{rupees(b.employer.esi)}</span>
          </div>
        ) : (
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">ESI</span>
            <span className="text-slate-400">not applied</span>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-white/10 pt-1 text-sm font-semibold">
          <span>Monthly CTC</span>
          <span className="tabular">{rupees(b.monthlyCtc)}</span>
        </div>
        <div className="flex justify-between text-sm font-bold text-volt-300">
          <span>Annual CTC</span>
          <span className="tabular">{rupees(b.annualCtc)}</span>
        </div>
      </div>
    </div>
  );
}

export function SalaryPanel({ employeeId, isSelf }: { employeeId: string; isSelf: boolean }) {
  const { can } = useSession();
  const [history, setHistory] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<null | "new" | "edit">(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<any[]>(`/api/employees/${employeeId}/salary`)
      .then(setHistory)
      .catch((e) => setError(e.message));
  }, [employeeId]);
  useEffect(load, [load]);

  if (error) return <Notice>{error}</Notice>;
  if (!history) return <Skeleton className="h-48" />;
  const current = history.find((h) => h.isActive) || history.find((h) => ["APPROVED", "SUPERSEDED"].includes(h.status));
  const pending = history.find((h) => h.status === "PENDING_APPROVAL");
  const scheduled = history.filter((h) => h.status === "APPROVED" && !h.isActive && new Date(h.effectiveFrom) > new Date());

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Salary structure</CardTitle>
            <CardDescription>
              {current ? `In force since ${monthLabel(current.effectiveFrom)} · calculated automatically from gross` : "No approved salary yet — payroll skips this employee until one is approved."}
            </CardDescription>
          </div>
          {can("salary.manage") && !isSelf && !pending && (
            <Button size="sm" onClick={() => setOpen("new")}>
              <TrendingUp className="h-4 w-4" /> {current ? "Revise salary" : "Set salary"}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {current ? <Breakup b={current.breakup} /> : <p className="text-sm text-slate-500">—</p>}
          {current && (
            <p className="mt-3 text-xs text-slate-500">
              PAN {current.pan} · {current.bankDetails?.bankName} A/C {current.bankDetails?.accountNo} (IFSC {current.bankDetails?.ifsc})
            </p>
          )}
          {scheduled.map((s) => (
            <Notice key={s._id} tone="info" className="mt-3">
              Approved revision to {rupees(s.gross)}/month takes effect from {monthLabel(s.effectiveFrom)}.
            </Notice>
          ))}
        </CardContent>
      </Card>

      {pending && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card>
            <CardHeader>
              <CardTitle>Proposed revision — from {monthLabel(pending.effectiveFrom)}</CardTitle>
              <CardDescription>
                {pending.reason} · proposed by {pending.proposedBy?.name} on {dt(pending.createdAt)}
                {current && ` · ${pending.gross >= current.gross ? "+" : ""}${(((pending.gross - current.gross) / current.gross) * 100).toFixed(1)}% on gross`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Breakup b={pending.breakup} />
            </CardContent>
          </Card>
          <div className="space-y-3">
            {can("salary.manage") && !isSelf && (
              <Card className="p-4">
                <p className="text-xs text-slate-500">Wrong figure, month or bank? Correct it — any approval already given is cleared and it goes for approval again.</p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" id="salary-edit-pending" onClick={() => setOpen("edit")}>
                    Edit revision
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    id="salary-withdraw-pending"
                    disabled={busy}
                    onClick={async () => {
                      const why = window.prompt("Withdraw this revision? The salary in force stays unchanged.\nReason (optional):");
                      if (why === null) return;
                      setBusy(true);
                      try {
                        await api(`/api/employees/${employeeId}/salary/${pending._id}?reason=${encodeURIComponent(why)}`, { method: "DELETE" });
                        load();
                      } catch (e: any) {
                        setError(e.message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Withdraw
                  </Button>
                </div>
              </Card>
            )}
            <ApprovalPanel kind="salary" id={pending._id} approvals={pending.approvals} active onDone={load} title="Revision approval" />
          </div>
        </div>
      )}

      {history.filter((h) => h !== current && h !== pending && !scheduled.includes(h)).length > 0 && (
        <Card className="p-4 sm:p-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Salary history</p>
          <ul className="space-y-1.5 text-sm">
            {history
              .filter((h) => h !== current && h !== pending && !scheduled.includes(h))
              .map((h) => (
                <li key={h._id} className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">
                    {rupees(h.gross)}/month from {monthLabel(h.effectiveFrom)}
                    {h.reason && <span className="text-xs text-slate-400"> · {h.reason}</span>}
                  </span>
                  <StatusBadge status={h.status} />
                </li>
              ))}
          </ul>
        </Card>
      )}

      {open && (
        <ReviseModal
          employeeId={employeeId}
          current={current}
          latest={history[0]}
          editing={open === "edit" ? pending : null}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function ReviseModal({ employeeId, current, latest, editing, onClose, onSaved }: { employeeId: string; current: any; latest?: any; editing?: any; onClose: () => void; onSaved: () => void }) {
  const now = new Date(Date.now() + 330 * 60000);
  const nextMonth = `${now.getUTCMonth() === 11 ? now.getUTCFullYear() + 1 : now.getUTCFullYear()}-${String(((now.getUTCMonth() + 1) % 12) + 1).padStart(2, "0")}`;
  const [mode, setMode] = useState<"GROSS" | "CTC">("GROSS");
  const base = editing || current;
  const onFile = editing || current || latest; // bank / PAN on file (the salary in force, else the last proposal)
  const [amount, setAmount] = useState(base ? String(Math.round((editing?.grossMonthly ?? base.gross) / 100)) : "");
  const [flags, setFlags] = useState(base?.fixedDeductions ? { pf: !!base.fixedDeductions.pf, esi: !!base.fixedDeductions.esi, professionalTax: !!base.fixedDeductions.professionalTax } : { pf: false, esi: false, professionalTax: true });
  const [effectiveMonth, setEffectiveMonth] = useState(editing ? new Date(new Date(editing.effectiveFrom).getTime() + 330 * 60000).toISOString().slice(0, 7) : nextMonth);
  const [reason, setReason] = useState(editing?.reason || "");
  const [bank, setBank] = useState({
    accountNo: onFile?.bankDetails?.accountNo || "",
    ifsc: onFile?.bankDetails?.ifsc || "",
    bankName: onFile?.bankDetails?.bankName || "",
    pan: onFile?.pan || "",
  });
  const bankOk = /^\d{6,18}$/.test(bank.accountNo) && /^[A-Z]{4}0[A-Z0-9]{6}$/.test(bank.ifsc) && bank.bankName.trim().length >= 2 && /^[A-Z]{5}\d{4}[A-Z]$/.test(bank.pan);
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!Number(amount)) return setPreview(null);
    const t = setTimeout(() => {
      api<any>("/api/salary/preview", { method: "POST", json: { mode, amount: Number(amount), flags, effectiveMonth } })
        .then((p) => setPreview(p.breakup))
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [mode, amount, flags, effectiveMonth]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const json = { mode, amount: Number(amount), flags, effectiveMonth, reason, bankDetails: { accountNo: bank.accountNo, ifsc: bank.ifsc, bankName: bank.bankName }, pan: bank.pan };
      if (editing) await api(`/api/employees/${employeeId}/salary/${editing._id}`, { method: "PATCH", json });
      else await api(`/api/employees/${employeeId}/salary`, { method: "POST", json });
      onSaved();
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={editing ? "Edit pending revision" : current ? "Revise salary" : "Set salary"}
      description="Enter a monthly gross or an annual CTC (it can go up or down) — the components, deductions and CTC are calculated automatically. Takes effect after Business Head and Managing Partner approval."
      maxWidth="4xl"
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[auto_1fr_1fr]">
          <div className="space-y-1.5">
            <Label>Enter as</Label>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              {(["GROSS", "CTC"] as const).map((m) => (
                <button key={m} onClick={() => setMode(m)} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", mode === m ? "bg-white shadow-sm" : "text-slate-500")}>
                  {m === "GROSS" ? "Monthly gross" : "Annual CTC"}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>{mode === "GROSS" ? "Gross per month (₹)" : "Annual CTC (₹)"}</Label>
            <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
          </div>
          <div className="space-y-1.5">
            <Label>Effective from</Label>
            <Input type="month" value={effectiveMonth} onChange={(e) => setEffectiveMonth(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          {(
            [
              ["pf", "Provident Fund"],
              ["esi", "ESI (applies only up to ₹21,000 gross)"],
              ["professionalTax", "Professional tax"],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={!!flags[k]} onChange={(e) => setFlags({ ...flags, [k]: e.target.checked })} />
              {l}
            </label>
          ))}
        </div>
        {preview ? (
          <>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-700">
              <Calculator className="h-3.5 w-3.5" /> Automatic breakup
              {current && ` · ${preview.gross >= current.gross ? "+" : ""}${rupees(preview.gross - current.gross)} on gross vs current`}
            </p>
            <Breakup b={preview} />
          </>
        ) : (
          <p className="text-sm text-slate-500">Enter an amount to see the breakup.</p>
        )}
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="space-y-1.5">
            <Label>Bank account no.</Label>
            <Input id="rev-acc" inputMode="numeric" value={bank.accountNo} onChange={(e) => setBank({ ...bank, accountNo: e.target.value.replace(/\D/g, "").slice(0, 18) })} />
          </div>
          <div className="space-y-1.5">
            <Label>IFSC</Label>
            <Input id="rev-ifsc" value={bank.ifsc} placeholder="SBIN0001234" onChange={(e) => setBank({ ...bank, ifsc: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11) })} />
          </div>
          <div className="space-y-1.5">
            <Label>Bank name</Label>
            <Input id="rev-bank" value={bank.bankName} onChange={(e) => setBank({ ...bank, bankName: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>PAN</Label>
            <Input id="rev-pan" value={bank.pan} placeholder="ABCDE1234F" onChange={(e) => setBank({ ...bank, pan: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) })} />
          </div>
        </div>
        {!bankOk && <p className="text-xs text-amber-700">Salary bank account (6–18 digits), IFSC (like SBIN0001234), bank name and PAN (like ABCDE1234F) are needed — they print on the payslip.</p>}
        <div className="space-y-1.5">
          <Label>Reason</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. annual appraisal, promotion" />
        </div>
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !preview || !reason.trim() || !bankOk} onClick={save} id="rev-save">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {editing ? "Save and send for approval again" : "Send for approval"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
