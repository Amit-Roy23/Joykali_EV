"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { api, Notice } from "@/components/workflow";
import { Field } from "@/components/network";
import { today } from "@/components/payments";

const money = (s: string) => s.replace(/[^\d.]/g, "");
const rs = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Active employees for pickers (all pages). */
export function useActiveEmployees(enabled: boolean) {
  const [list, setList] = useState<any[]>([]);
  useEffect(() => {
    if (!enabled) return;
    (async () => {
      const out: any[] = [];
      for (let page = 1; page <= 10; page++) {
        const rows = await api<any[]>(`/api/employees?status=ACTIVE&limit=100&page=${page}`).catch(() => []);
        out.push(...(rows || []));
        if (!rows || rows.length < 100) break;
      }
      setList(out.sort((a, b) => a.name.localeCompare(b.name)));
    })();
  }, [enabled]);
  return list;
}

function EmployeePick({ id, value, onChange, list, exclude }: { id: string; value: string; onChange: (v: string) => void; list: any[]; exclude?: string }) {
  return (
    <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose employee…</option>
      {list
        .filter((e) => String(e._id) !== exclude)
        .map((e) => (
          <option key={e._id} value={e._id}>
            {e.name} · {e.employeeCode} · {e.designation || e.role}
          </option>
        ))}
    </select>
  );
}

/** HR / Accounts enter a salary advance or loan for an employee who could not request it. */
export function GiveAdvanceForm({ open, onClose, onSaved, me }: { open: boolean; onClose: () => void; onSaved: (msg: string) => void; me?: string }) {
  const emps = useActiveEmployees(open);
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({ employeeId: "", kind: "ADVANCE", amount: "", tenureMonths: "6", reason: "" });
  }, [open]);
  const check = () => {
    if (!v.employeeId) return "Choose the employee";
    if (!(Number(v.amount) >= 1000)) return "Enter the amount (minimum ₹1,000)";
    if (v.kind === "LOAN" && !(Number(v.tenureMonths) >= 2 && Number(v.tenureMonths) <= 24)) return "Loan tenure must be 2–24 months";
    if (String(v.reason || "").trim().length < 3) return "Write the reason";
    return null;
  };
  const save = async () => {
    const bad = check();
    setErr(bad);
    if (bad) return;
    setBusy(true);
    try {
      const r = await api<any>("/api/hr/advances", { method: "POST", json: { employeeId: v.employeeId, kind: v.kind, amountRupees: Number(v.amount), tenureMonths: Number(v.tenureMonths), reason: v.reason } });
      const signed = (r.approvals || []).length;
      onSaved(`${r.code} entered for ${r.employeeName}${r.status === "ACTIVE" ? " — approved" : signed ? " — your approval added, now with the Managing Partner" : " — sent to the Business Head and Managing Partner for approval"}. Once approved, Accounts pays it from the Payments desk.`);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen={open} onClose={onClose} title="Give an advance / loan" description="For an employee who could not request it themselves. Same limits and approval (Business Head → Managing Partner); after approval Accounts pays it and it is recovered from salary." maxWidth="xl">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Employee" className="sm:col-span-2">
          <EmployeePick id="ga-emp" value={v.employeeId || ""} onChange={(x) => setV({ ...v, employeeId: x })} list={emps} exclude={me} />
        </Field>
        <Field label="Type">
          <select id="ga-kind" className="field" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })}>
            <option value="ADVANCE">Salary advance (recovered next month)</option>
            <option value="LOAN">Loan (monthly instalments)</option>
          </select>
        </Field>
        <Field label="Amount (₹)">
          <Input id="ga-amt" inputMode="decimal" value={v.amount || ""} onChange={(e) => setV({ ...v, amount: money(e.target.value) })} />
        </Field>
        {v.kind === "LOAN" && (
          <Field label="Months to repay (2–24)">
            <Input id="ga-tenure" inputMode="numeric" value={v.tenureMonths || ""} onChange={(e) => setV({ ...v, tenureMonths: e.target.value.replace(/\D/g, "") })} />
          </Field>
        )}
        {v.kind === "LOAN" && Number(v.amount) > 0 && Number(v.tenureMonths) >= 2 && (
          <p className="self-end pb-2 text-sm text-slate-600">≈ {rs(Math.ceil((Number(v.amount) * 100) / Number(v.tenureMonths)))} a month</p>
        )}
        <Field label="Reason" className="sm:col-span-2">
          <Input id="ga-reason" value={v.reason || ""} onChange={(e) => setV({ ...v, reason: e.target.value })} placeholder="e.g. medical emergency — asked on phone" />
        </Field>
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="ga-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </Button>
      </div>
    </Modal>
  );
}

/** A credit note (pay more) or debit note (deduct) on an employee's salary, settled in payroll. */
export function StaffNoteForm({ kind, open, onClose, onSaved, reasons, me }: { kind: "CREDIT" | "DEBIT"; open: boolean; onClose: () => void; onSaved: (msg: string) => void; reasons: string[]; me?: string }) {
  const emps = useActiveEmployees(open);
  const debit = kind === "DEBIT";
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({ employeeId: "", amount: "", reason: reasons[0] || "", narration: "", date: today(), startPeriod: "" });
  }, [open, reasons]);
  const check = () => {
    if (!v.employeeId) return "Choose the employee";
    if (!(Number(v.amount) > 0)) return "Enter the amount";
    if (!v.reason) return "Choose the reason";
    if (v.reason === "Other" && String(v.narration || "").trim().length < 3) return "Write what the note is for";
    return null;
  };
  const save = async () => {
    const bad = check();
    setErr(bad);
    if (bad) return;
    setBusy(true);
    try {
      const r = await api<any>("/api/hr/staff-notes", { method: "POST", json: { employeeId: v.employeeId, kind, amountRupees: v.amount, reason: v.reason, narration: v.narration, date: v.date, startPeriod: v.startPeriod || undefined } });
      onSaved(`${debit ? "Debit" : "Credit"} note ${r.code} for ${r.employeeName}: ${rs(r.amount)} ${debit ? "will be deducted in" : "will be added to"} the ${r.startPeriod} salary`);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={debit ? "Staff debit note" : "Staff credit note"}
      description={debit ? "Money the employee owes (cash short, damage, excess paid…). It is deducted in the next payroll; if it is more than that month's pay, the rest is deducted the month after." : "Money owed to the employee (arrears, bonus, allowance missed…). It is added to the next payroll."}
      maxWidth="xl"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Employee" className="sm:col-span-2">
          <EmployeePick id="sn-emp" value={v.employeeId || ""} onChange={(x) => setV({ ...v, employeeId: x })} list={emps} exclude={me} />
        </Field>
        <Field label="Amount (₹)">
          <Input id="sn-amt" inputMode="decimal" value={v.amount || ""} onChange={(e) => setV({ ...v, amount: money(e.target.value) })} />
        </Field>
        <Field label="Date">
          <Input id="sn-date" type="date" max={today()} value={v.date || ""} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </Field>
        <Field label="Reason">
          <select id="sn-reason" className="field" value={v.reason || ""} onChange={(e) => setV({ ...v, reason: e.target.value })}>
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        <Field label="From the salary of (optional)">
          <Input id="sn-period" type="month" value={v.startPeriod || ""} onChange={(e) => setV({ ...v, startPeriod: e.target.value })} />
          <span className="mt-1 block text-xs text-slate-500">Blank = the next payroll that is not locked yet.</span>
        </Field>
        <Field label={v.reason === "Other" ? "What is it for?" : "Details (optional)"} className="sm:col-span-2">
          <Input id="sn-nar" value={v.narration || ""} onChange={(e) => setV({ ...v, narration: e.target.value })} placeholder={debit ? "e.g. ₹500 short in cash handover 12 Dec" : "e.g. Diwali bonus"} />
        </Field>
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="sn-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save {debit ? "debit" : "credit"} note
        </Button>
      </div>
    </Modal>
  );
}
