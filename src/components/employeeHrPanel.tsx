"use client";

import React, { useCallback, useEffect, useState } from "react";
import { IdCard } from "lucide-react";
import { EmployeeDocuments } from "@/components/employeeDocs";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useSession } from "@/components/layout/session";
import { api, Notice } from "@/components/workflow";
import { MonthGrid, payRuleText } from "@/components/hr";

/** HR view of one employee: assignment (department, shift, attendance mode), documents, ID card, this month. */
export function EmployeeHrPanel({ employee }: { employee: any }) {
  const { can, user } = useSession();
  const isHr = can("hr.manage");
  const [deps, setDeps] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [month, setMonth] = useState<any>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({
    departmentId: String(employee.department?._id || employee.department || ""),
    shiftId: String(employee.shift?._id || employee.shift || ""),
    attendanceMode: employee.attendanceMode || "FIELD",
    noticeDays: String(employee.noticeDays ?? 30),
    uan: employee.uan || "",
    esiNumber: employee.esiNumber || "",
    dob: employee.profile?.dob || "",
    gender: employee.profile?.gender || "",
    payrollExcluded: !!employee.payrollExcluded,
    payrollExcludedReason: employee.payrollExcludedReason || "",
    payRule: employee.payRule || "DEFAULT",
    paidOffsPerMonth: employee.paidOffsPerMonth == null ? "" : String(employee.paidOffsPerMonth),
  });
  const [companyRule, setCompanyRule] = useState<any>(null);
  const id = String(employee._id);
  const load = useCallback(() => {
    api<any>(`/api/hr/attendance?employeeId=${id}`).then(setMonth).catch(() => setMonth(null));
  }, [id]);
  useEffect(() => {
    load();
    if (isHr) {
      api<any[]>("/api/hr/departments").then(setDeps).catch(() => {});
      api<any[]>("/api/hr/shifts").then(setShifts).catch(() => {});
      api<any>("/api/hr/pay-rules").then(setCompanyRule).catch(() => setCompanyRule(null));
    }
  }, [load, isHr]);
  const save = async () => {
    setErr(null);
    setMsg(null);
    try {
      await api(`/api/hr/profile/${id}`, { method: "PUT", json: { ...f, noticeDays: Number(f.noticeDays), paidOffsPerMonth: f.paidOffsPerMonth === "" ? null : Number(f.paidOffsPerMonth) } });
      load();
      setMsg("Saved");
    } catch (e: any) {
      setErr(e.message);
    }
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle>HR record</CardTitle>
            <CardDescription>Department, shift and how attendance is taken</CardDescription>
          </div>
          <a href={`/api/hr/idcard/${id}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink-900 px-3 text-sm font-semibold text-white">
            <IdCard className="h-4 w-4" /> ID card
          </a>
        </CardHeader>
        <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Department</Label>
            <select id="hr-dep" className="field" disabled={!isHr} value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })}>
              <option value="">—</option>
              {deps.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
              {!isHr && employee.department?.name && <option value={f.departmentId}>{employee.department.name}</option>}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Shift</Label>
            <select id="hr-shift" className="field" disabled={!isHr} value={f.shiftId} onChange={(e) => setF({ ...f, shiftId: e.target.value })}>
              <option value="">Default shift</option>
              {shifts.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name} {s.start}–{s.end}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Attendance</Label>
            <select id="hr-mode" className="field" disabled={!isHr || employee.role === "MANAGING_PARTNER"} value={employee.role === "MANAGING_PARTNER" ? "NONE" : f.attendanceMode} onChange={(e) => setF({ ...f, attendanceMode: e.target.value })}>
              <option value="FIELD">Field — selfie + GPS anywhere</option>
              <option value="OFFICE">Office — within office radius</option>
              <option value="HYBRID">Office + field — office punch in range, selfie + GPS outside</option>
              <option value="NONE">No attendance — never punches, no pay cut for absence</option>
            </select>
            {employee.role === "MANAGING_PARTNER" && <p className="text-xs text-slate-500">The Managing Partner never marks attendance.</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Notice period (days)</Label>
            <Input id="hr-notice" disabled={!isHr} inputMode="numeric" value={f.noticeDays} onChange={(e) => setF({ ...f, noticeDays: e.target.value.replace(/\D/g, "") })} />
          </div>
          <div className="space-y-1.5">
            <Label>PF UAN (12 digits)</Label>
            <Input id="hr-uan" disabled={!isHr} inputMode="numeric" value={f.uan} onChange={(e) => setF({ ...f, uan: e.target.value.replace(/\D/g, "").slice(0, 12) })} />
          </div>
          <div className="space-y-1.5">
            <Label>ESI IP number (10 digits)</Label>
            <Input id="hr-esi" disabled={!isHr} inputMode="numeric" value={f.esiNumber} onChange={(e) => setF({ ...f, esiNumber: e.target.value.replace(/\D/g, "").slice(0, 10) })} />
          </div>
          <div className="space-y-1.5">
            <Label>Date of birth</Label>
            <Input id="hr-dob" disabled={!isHr} type="date" value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Gender</Label>
            <select id="hr-gender" className="field" disabled={!isHr} value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })}>
              <option value="">—</option>
              <option>Female</option>
              <option>Male</option>
              <option>Other</option>
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Payroll</Label>
            <select id="hr-payroll" className="field" disabled={!isHr} value={f.payrollExcluded ? "OFF" : "ON"} onChange={(e) => setF({ ...f, payrollExcluded: e.target.value === "OFF" })}>
              <option value="ON">On payroll — payslip every month</option>
              <option value="OFF">Not on payroll — no payslip (paid some other way)</option>
            </select>
            {f.payrollExcluded && (
              <Input id="hr-payroll-why" disabled={!isHr} value={f.payrollExcludedReason} onChange={(e) => setF({ ...f, payrollExcludedReason: e.target.value })} placeholder="Why? e.g. contract — paid by voucher" />
            )}
            <p className="text-xs text-slate-500">To leave someone out for one month only, use “Skip” on that month&apos;s payroll run instead.</p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Pay for days off</Label>
            <select id="hr-pay-rule" className="field" disabled={!isHr} value={f.payRule} onChange={(e) => setF({ ...f, payRule: e.target.value })}>
              <option value="DEFAULT">Company rule (HR setup)</option>
              <option value="STANDARD">Leave balance — paid leave is paid, other absence is cut</option>
              <option value="NO_WORK_NO_PAY">No work, no pay — every day off is cut</option>
              <option value="PAID_OFFS">Fixed days off a month without pay cut</option>
            </select>
            {(f.payRule === "PAID_OFFS" || (f.payRule === "DEFAULT" && companyRule?.payRule === "PAID_OFFS")) && (
              <Input id="hr-paid-offs" disabled={!isHr} inputMode="decimal" value={f.paidOffsPerMonth} onChange={(e) => setF({ ...f, paidOffsPerMonth: e.target.value.replace(/[^\d.]/g, "") })} placeholder={`Days off a month — empty = company number${companyRule ? ` (${companyRule.paidOffsPerMonth})` : ""}`} />
            )}
            {month?.summary?.rule && !month.exempt && <p className="text-xs text-slate-500">Now: {payRuleText(month.summary)}</p>}
          </div>
          {isHr && (
            <Button size="sm" className="sm:col-span-2 sm:justify-self-start" onClick={save}>
              Save
            </Button>
          )}
          {msg && <Notice tone="success" className="sm:col-span-2">{msg}</Notice>}
          {err && <Notice className="sm:col-span-2">{err}</Notice>}
        </div>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>This month&apos;s attendance</CardTitle>
          <CardDescription>
            {month?.exempt ? "No attendance is taken for this person" : month ? `Present ${month.summary.present}/${month.summary.workingDays} · late ${month.summary.lateCount} · loss of pay ${month.summary.lop}` : "—"}
          </CardDescription>
        </CardHeader>
        <div className="px-5 pb-5">{month && !month.exempt && <MonthGrid days={month.days} />}</div>
      </Card>
      {(isHr || can("employee.manage") || String(user?.userId) === id) && <EmployeeDocuments employeeId={id} self={String(user?.userId) === id} />}
    </div>
  );
}
