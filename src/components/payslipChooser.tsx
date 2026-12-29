"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/kit";
import { api, Notice } from "@/components/workflow";

export type SkipItem = { employeeId: string; reason: string };
type Row = { _id: string; name: string; employeeCode: string; designation: string; role: string; payslip: boolean; reason: string };

/**
 * "Who gets a payslip this month?" — everyone on the payroll, ticked. Untick someone to give them
 * no payslip this month (a reason is needed). Calls onChange with the people unticked.
 */
export function PayslipChooser({ year, month, onChange }: { year: number; month: number; onChange: (skip: SkipItem[], ok: boolean) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [notOn, setNotOn] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [common, setCommon] = useState("");

  useEffect(() => {
    setRows(null);
    setErr(null);
    api<any>(`/api/payroll/candidates?year=${year}&month=${month}`)
      .then((r) => {
        setRows(r.staff);
        setNotOn(r.notOnPayroll || []);
      })
      .catch((e) => setErr(e.message));
  }, [year, month]);

  useEffect(() => {
    if (!rows) return;
    const off = rows.filter((r) => !r.payslip);
    onChange(
      off.map((r) => ({ employeeId: r._id, reason: (r.reason || common).trim() })),
      off.every((r) => (r.reason || common).trim().length >= 3)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, common]);

  const shown = useMemo(() => (rows || []).filter((r) => !q || `${r.name} ${r.employeeCode} ${r.designation}`.toLowerCase().includes(q.toLowerCase())), [rows, q]);
  const set = (id: string, patch: Partial<Row>) => setRows((rs) => (rs || []).map((r) => (r._id === id ? { ...r, ...patch } : r)));

  if (err) return <Notice>{err}</Notice>;
  if (!rows) return <Skeleton className="h-40" />;
  const off = rows.filter((r) => !r.payslip);
  const missing = off.filter((r) => !(r.reason || common).trim()).length;

  return (
    <div className="space-y-2" id="payslip-chooser">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          Who gets a payslip this month? <span className="font-normal text-slate-500" id="pc-count">{rows.length - off.length} of {rows.length}</span>
        </p>
        <div className="flex gap-2 text-xs">
          <button type="button" className="font-semibold text-brand-700" onClick={() => setRows(rows.map((r) => ({ ...r, payslip: true })))}>
            Tick all
          </button>
        </div>
      </div>
      <p className="text-xs text-slate-500">Untick anyone who should get no payslip this month (e.g. on long leave, left mid-month, paid separately). Their advance instalment, claims and staff notes wait for next month.</p>
      {rows.length > 8 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <Input aria-label="Find employee" className="h-9 pl-8" placeholder="Find employee" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
        {shown.map((r) => (
          <li key={r._id} className="px-3 py-2" data-emp={r.employeeCode}>
            <label className="flex cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={r.payslip} onChange={(e) => set(r._id, { payslip: e.target.checked })} />
              <span className="min-w-0 flex-1">
                <span className={r.payslip ? "font-medium" : "font-medium text-slate-400 line-through"}>{r.name}</span>{" "}
                <span className="font-mono text-[11px] text-slate-400">{r.employeeCode}</span>
                {r.designation && <span className="block truncate text-[11px] text-slate-500">{r.designation}</span>}
              </span>
              {!r.payslip && <span className="shrink-0 rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">no payslip</span>}
            </label>
            {!r.payslip && (
              <Input aria-label={`Reason for ${r.name}`} className="mt-1.5 h-8 text-xs" value={r.reason} onChange={(e) => set(r._id, { reason: e.target.value })} placeholder={common ? `Reason (empty = “${common}”)` : "Why no payslip? e.g. on long leave without pay"} />
            )}
          </li>
        ))}
      </ul>
      {off.length > 1 && (
        <Input aria-label="Same reason for all unticked" className="h-8 text-xs" value={common} onChange={(e) => setCommon(e.target.value)} placeholder="Same reason for everyone unticked (optional)" />
      )}
      {missing > 0 && <p className="text-xs font-semibold text-amber-700">Write why for {missing} unticked {missing === 1 ? "person" : "people"}.</p>}
      {notOn.length > 0 && (
        <p className="text-[11px] text-slate-500">
          Never on payroll (employee page → HR record): {notOn.map((n: any) => n.name).join(", ")}
        </p>
      )}
    </div>
  );
}
