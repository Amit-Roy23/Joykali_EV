"use client";
import { useSession } from "@/components/layout/session";
import { ApprovalPanel } from "@/components/workflow";

import React, { useEffect, useState, use } from "react";
import { StatutoryCard } from "@/components/statutoryCard";
import Link from "next/link";
import {
  Users,
  ArrowLeft,
  Download,
  Lock,
  CheckCircle,
  FileSpreadsheet,
  FileArchive,
  Edit2,
  DollarSign,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Modal } from "@/components/ui/modal";
import { PayslipChooser, type SkipItem } from "@/components/payslipChooser";
import { Input, Label } from "@/components/ui/input";
import { formatINR } from "@/lib/money";
import { lopFromDaysOff } from "@/lib/attendance";

export default function PayrollRunDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { can } = useSession();
  const { id } = use(params);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Adjustment Modal
  const [selectedEntry, setSelectedEntry] = useState<any>(null);
  const [adjWorkingDays, setAdjWorkingDays] = useState(30);
  const [adjLopDays, setAdjLopDays] = useState(0);
  const [adjDaysOff, setAdjDaysOff] = useState("");
  const [adjAmount, setAdjAmount] = useState(0);
  const [adjReason, setAdjReason] = useState("");
  const [adjTds, setAdjTds] = useState(0);
  const [adjAdvance, setAdjAdvance] = useState(0);
  const [savingAdj, setSavingAdj] = useState(false);
  const [skipFor, setSkipFor] = useState<any>(null);
  const [skipReason, setSkipReason] = useState("");
  const [skipErr, setSkipErr] = useState<string | null>(null);
  const [skipBusy, setSkipBusy] = useState(false);
  const [chooseOpen, setChooseOpen] = useState(false);
  const [choice, setChoice] = useState<{ skip: SkipItem[]; ok: boolean }>({ skip: [], ok: true });
  const [chooseErr, setChooseErr] = useState<string | null>(null);
  const saveChoice = async () => {
    if (!choice.ok) return setChooseErr("Write why for everyone unticked");
    setSkipBusy(true);
    setChooseErr(null);
    try {
      const res = await fetch(`/api/payroll/runs/${id}/skip`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skip: choice.skip }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.success === false) throw new Error(j.error || "Failed");
      setChooseOpen(false);
      fetchRun();
    } catch (e: any) {
      setChooseErr(e.message);
    } finally {
      setSkipBusy(false);
    }
  };
  const skip = async (employeeId: string, include: boolean, reason?: string) => {
    setSkipBusy(true);
    setSkipErr(null);
    try {
      const res = await fetch(`/api/payroll/runs/${id}/skip`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employeeId, include, reason }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.success === false) throw new Error(j.error || "Failed");
      setSkipFor(null);
      setSkipReason("");
      fetchRun();
    } catch (e: any) {
      if (include) alert(e.message);
      else setSkipErr(e.message);
    } finally {
      setSkipBusy(false);
    }
  };

  const fetchRun = () => {
    setLoading(true);
    fetch(`/api/payroll/runs/${id}`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success) setData(res.data);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchRun();
  }, [id]);

  const handleOpenAdjust = (entry: any) => {
    setSelectedEntry(entry);
    setAdjWorkingDays(entry.workingDays);
    setAdjLopDays(entry.lopDays);
    setAdjDaysOff(entry.daysOff != null ? String(entry.daysOff) : "");
    setAdjAmount(0);
    setAdjReason("");
    setAdjTds((entry.deductions?.tds || 0) / 100);
    setAdjAdvance((entry.deductions?.advanceRecovery || 0) / 100);
  };

  const handleSaveAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEntry) return;

    setSavingAdj(true);
    try {
      const res = await fetch(`/api/payroll/runs/${id}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryId: selectedEntry._id,
          workingDays: adjWorkingDays,
          ...(selectedEntry.hrAuto?.payRule ? (adjDaysOff !== "" ? { daysOff: Number(adjDaysOff) } : {}) : { lopDays: adjLopDays }),
          adjustment: adjAmount !== 0 ? { amount: adjAmount, reason: adjReason } : undefined,
          tds: adjTds,
          advanceRecovery: adjAdvance,
        }),
      });

      const resData = await res.json();
      if (!res.ok || !resData.success) {
        alert(resData.error || "Adjustment failed");
        setSavingAdj(false);
        return;
      }
      setSelectedEntry(null);
      setSavingAdj(false);
      fetchRun();
    } catch (e: any) {
      alert(e.message);
      setSavingAdj(false);
    }
  };

  const handleApprove = async () => {
    if (!confirm("Approve this payroll run? This will finalize payouts and allow downloading payslips.")) return;
    try {
      const res = await fetch(`/api/payroll/runs/${id}/approve`, { method: "POST" });
      const resData = await res.json();
      if (!res.ok || !resData.success) {
        alert(resData.error || "Approval failed");
        return;
      }
      fetchRun();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleLock = async () => {
    if (
      !confirm(
        "LOCK this payroll run? Locking is PERMANENT and will freeze all salary structures and incentives for this month."
      )
    )
      return;
    try {
      const res = await fetch(`/api/payroll/runs/${id}/lock`, { method: "POST" });
      const resData = await res.json();
      if (!res.ok || !resData.success) {
        alert(resData.error || "Lock failed");
        return;
      }
      fetchRun();
    } catch (e: any) {
      alert(e.message);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading payroll register...</div>;
  }

  if (!data?.run) {
    return <div className="p-6 text-red-600">Payroll run not found.</div>;
  }

  const { run, entries = [] } = data;
  // Salary-sheet columns of this run (template columns; older runs show the four fixed ones).
  const linesOf = (e: any) =>
    e.earningLines?.length
      ? e.earningLines
      : [
          { key: "basic", name: "Basic", amount: e.earnings.basic },
          { key: "hra", name: "HRA", amount: e.earnings.hra },
          { key: "conveyance", name: "Conveyance", amount: e.earnings.conveyance },
          { key: "special", name: "Allowances", amount: e.earnings.otherAllowances },
        ];
  const sheetCols: Array<{ key: string; name: string }> = [];
  for (const e of entries) for (const l of linesOf(e)) if (!sheetCols.some((c) => c.key === l.key)) sheetCols.push({ key: l.key, name: l.name });
  const isLocked = run.status === "LOCKED";
  const isApproved = run.status === "APPROVED" || isLocked;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/payroll">
            <Button variant="outline" size="icon">
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold font-mono text-slate-900">{run.runCode}</h1>
              <Badge
                variant={
                  isLocked ? "default" : isApproved ? "success" : "warning"
                }
              >
                {run.status}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              Period: {run.month}/{run.year} • Processed for {entries.length} staff members
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!isLocked && can("payroll.adjust") && (
            <Button id="choose-payslips" size="sm" variant="outline" onClick={() => { setChooseErr(null); setChooseOpen(true); }}>
              <Users className="w-4 h-4" /> Who gets a payslip{(run.skipped || []).length ? ` (${(run.skipped || []).length} left out)` : ""}
            </Button>
          )}
          {/* Excel Register */}
          {can("payroll.view") && (
            <a href={`/api/payroll/runs/${run._id}/excel`} download>
              <Button variant="outline" size="sm">
                <FileSpreadsheet className="w-4 h-4" /> Export Register (Excel)
              </Button>
            </a>
          )}

          {/* Bulk ZIP Payslips */}
          {isApproved && (
            <a href={`/api/payroll/runs/${run._id}/bulk-payslips`} download>
              <Button size="sm" variant="secondary" className="bg-brand-100 text-brand-800 hover:bg-brand-200">
                <FileArchive className="w-4 h-4" /> Download All Payslips (ZIP)
              </Button>
            </a>
          )}


          {/* Lock Button */}
          {run.status === "APPROVED" && can("payroll.lock") && (
            <Button size="sm" onClick={handleLock} className="bg-slate-900 hover:bg-slate-800 text-white">
              <Lock className="w-4 h-4" /> Lock Payout
            </Button>
          )}
        </div>
      </div>

      {/* Two-signature approval: Business Head, then Managing Partner */}
      {["DRAFT", "UNDER_REVIEW"].includes(run.status) && (
        <ApprovalPanel
          kind="payroll"
          id={String(run._id)}
          approvals={run.approvals}
          active
          onDone={fetchRun}
          title="Payroll approval"
          note={run.notes ? <>Note: {run.notes}</> : "Any adjustment after a signature clears the approvals so the final figures are signed."}
        />
      )}

      {/* Financial Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="border-l-4 border-l-slate-400">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 uppercase">Headcount</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-800">{entries.length} Staff</div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-brand-500">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 uppercase">Total Gross Earnings</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              {formatINR(run.totals?.totalGross || 0)}
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-red-500">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 uppercase">Total Deductions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              -{formatINR(run.totals?.totalDeductions || 0)}
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-teal-500">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 uppercase">Net Disbursable</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-brand-700">
              {formatINR(run.totals?.totalNet || 0)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Entries Register Table */}
      <StatutoryCard runId={run._id} />

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Employee Payout Register</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee</TableHead>
                <TableHead>Days (Paid / LOP)</TableHead>
                {sheetCols.map((c) => (
                  <TableHead key={c.key} className="text-right whitespace-nowrap">
                    {c.name}
                  </TableHead>
                ))}
                <TableHead className="text-right">Incentives</TableHead>
                <TableHead className="text-right">Gross</TableHead>
                <TableHead className="text-right whitespace-nowrap">PF / ESI / PT</TableHead>
                <TableHead className="text-right">Deductions</TableHead>
                <TableHead className="text-right">Net Pay</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry: any) => {
                return (
                  <TableRow key={entry._id}>
                    <TableCell>
                      <p className="text-xs font-bold text-slate-900">{entry.employee?.name}</p>
                      <p className="text-[10px] font-mono text-slate-400">
                        {entry.employee?.employeeCode} • {entry.employee?.role}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs">
                      {entry.paidDays} / {entry.workingDays}
                      {entry.lopDays > 0 && (
                        <span className="text-red-500 ml-1 font-semibold">({entry.lopDays} LOP)</span>
                      )}
                      {entry.hrAuto?.attendance?.rule === "NO_WORK_NO_PAY" && <p className="text-[10px] text-slate-400">no work, no pay</p>}
                      {entry.hrAuto?.payRule && (
                        <p className={`text-[10px] ${entry.hrAuto.payRule.entered ? "text-slate-400" : "font-semibold text-amber-600"}`} data-rule-note>
                          {!entry.hrAuto.payRule.entered
                            ? "days off not entered — Adjust"
                            : entry.hrAuto.payRule.rule === "PAID_OFFS"
                              ? `${entry.daysOff} off · ${entry.hrAuto.payRule.used}/${entry.hrAuto.payRule.allowed} free`
                              : `${entry.daysOff} off · no work, no pay`}
                        </p>
                      )}
                      {entry.hrAuto?.attendance?.rule === "PAID_OFFS" && (
                        <p className="text-[10px] text-slate-400">
                          {entry.hrAuto.attendance.paidOffsUsed}/{entry.hrAuto.attendance.paidOffsAllowed} free days off used
                        </p>
                      )}
                    </TableCell>
                    {sheetCols.map((c) => (
                      <TableCell key={c.key} className="text-right text-xs">
                        {formatINR(linesOf(entry).find((l: any) => l.key === c.key)?.amount || 0)}
                      </TableCell>
                    ))}
                    <TableCell className="text-right text-xs font-semibold text-brand-600">
                      {formatINR(entry.earnings.incentives)}
                    </TableCell>
                    <TableCell className="text-right text-xs font-medium">
                      {formatINR(entry.grossPay)}
                    </TableCell>
                    <TableCell className="text-right text-[11px] text-slate-600 whitespace-nowrap">
                      {formatINR(entry.deductions.pf)} / {formatINR(entry.deductions.esi)} / {formatINR(entry.deductions.professionalTax)}
                    </TableCell>
                    <TableCell className="text-right text-xs text-red-600">
                      -{formatINR(entry.totalDeductions)}
                    </TableCell>
                    <TableCell className="text-right text-xs font-bold text-slate-900">
                      {formatINR(entry.netPay)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {!isLocked && can("payroll.adjust") && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenAdjust(entry)}
                            className="text-xs h-7"
                          >
                            <Edit2 className="w-3.5 h-3.5 mr-1" /> Adjust
                          </Button>
                        )}
                        {!isLocked && can("payroll.adjust") && (
                          <Button variant="ghost" size="sm" className="h-7 text-xs text-slate-500" title="No payslip for this employee this month" onClick={() => { setSkipErr(null); setSkipReason(""); setSkipFor(entry); }}>
                            Skip
                          </Button>
                        )}
                        <a
                          href={`/api/payslips/${entry._id}/pdf`}
                          target="_blank"
                          rel="noreferrer"
                          title="Download Payslip PDF"
                        >
                          <Button variant="ghost" size="icon">
                            <Download className="w-4 h-4 text-brand-600" />
                          </Button>
                        </a>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {((run.skipped || []).length > 0 || (data.notOnPayroll || []).length > 0) && (
        <Card id="payroll-skipped">
          <CardHeader>
            <CardTitle className="text-sm">No payslip this month</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(run.skipped || []).map((s: any) => (
              <div key={String(s.employee)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    {s.name} <span className="font-mono text-xs font-normal text-slate-400">{s.employeeCode}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Skipped for this month · {s.reason} · by {s.byName}. Their advance instalment, claims and staff notes wait for next month.
                  </p>
                </div>
                {!isLocked && can("payroll.adjust") && (
                  <Button size="sm" variant="outline" disabled={skipBusy} onClick={() => skip(String(s.employee), true)}>
                    Include again
                  </Button>
                )}
              </div>
            ))}
            {(data.notOnPayroll || []).map((u: any) => (
              <div key={u._id} className="rounded-lg border border-dashed border-slate-200 px-3 py-2">
                <p className="font-semibold text-slate-900">
                  {u.name} <span className="font-mono text-xs font-normal text-slate-400">{u.employeeCode}</span>
                </p>
                <p className="text-xs text-slate-500">Not on payroll (set in Employees → HR){u.payrollExcludedReason ? ` · ${u.payrollExcludedReason}` : ""}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Modal isOpen={!!skipFor} onClose={() => setSkipFor(null)} title={skipFor ? `No payslip for ${skipFor.employee?.name} this month` : ""} description="They are left out of this run: no payslip, no salary paid, no advance instalment recovered; claims and staff notes wait for the next payroll. You can include them again until the run is locked. Approvals collected so far are cleared.">
        <Label htmlFor="skip-reason">Why?</Label>
        <Input id="skip-reason" className="mt-1" value={skipReason} onChange={(e) => setSkipReason(e.target.value)} placeholder="e.g. on long leave without pay / paid separately" />
        {skipErr && <p className="mt-2 text-sm text-red-600">{skipErr}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setSkipFor(null)}>
            Cancel
          </Button>
          <Button id="skip-save" disabled={skipBusy} onClick={() => (skipReason.trim().length < 3 ? setSkipErr("Write the reason") : skip(String(skipFor.employee?._id), false, skipReason))}>
            No payslip this month
          </Button>
        </div>
      </Modal>

      <Modal isOpen={chooseOpen} onClose={() => setChooseOpen(false)} maxWidth="2xl" title={`Payslips for ${run.month}/${run.year}`} description="Ticked people get a payslip in this run. Saving rebuilds the run; manual adjustments of the others are kept, approvals collected so far are cleared.">
        {chooseOpen && <PayslipChooser year={run.year} month={run.month} onChange={(skip, ok) => setChoice({ skip, ok })} />}
        {chooseErr && <p className="mt-2 text-sm text-red-600">{chooseErr}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setChooseOpen(false)}>Cancel</Button>
          <Button id="choose-save" disabled={skipBusy} onClick={saveChoice}>{skipBusy ? "Saving…" : "Save"}</Button>
        </div>
      </Modal>

      {/* Adjust Entry Modal */}
      <Modal
        isOpen={!!selectedEntry}
        onClose={() => setSelectedEntry(null)}
        title={`Adjust Payroll Entry: ${selectedEntry?.employee?.name}`}
        description="Modify attendance/loss-of-pay days or apply discretionary bonuses/deductions"
      >
        <form onSubmit={handleSaveAdjust} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Working Days in Month *</Label>
              <Input
                type="number"
                min={1}
                max={31}
                value={adjWorkingDays}
                onChange={(e) => setAdjWorkingDays(Number(e.target.value))}
                className="mt-1"
              />
            </div>
            {selectedEntry?.hrAuto?.payRule ? (
              <div>
                <Label htmlFor="adj-days-off">Days off taken this month</Label>
                <Input id="adj-days-off" inputMode="decimal" value={adjDaysOff} onChange={(e) => setAdjDaysOff(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 3" className="mt-1" />
              </div>
            ) : (
              <div>
                <Label>Loss of Pay (LOP Days)</Label>
                <Input
                  type="number"
                  min={0}
                  max={31}
                  value={adjLopDays}
                  onChange={(e) => setAdjLopDays(Number(e.target.value))}
                  className="mt-1"
                />
              </div>
            )}
          </div>
          {selectedEntry?.hrAuto?.payRule && <RuleHint rule={selectedEntry.hrAuto.payRule} daysOff={adjDaysOff} />}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Manual Adjustment Amount (₹)</Label>
              <Input
                type="number"
                placeholder="+ for Bonus, - for Penalty"
                value={adjAmount || ""}
                onChange={(e) => setAdjAmount(Number(e.target.value))}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Adjustment Reason</Label>
              <Input
                placeholder="e.g. Festival advance, incentive adjustment"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>TDS Tax Deduction (₹)</Label>
              <Input
                type="number"
                min={0}
                value={adjTds}
                onChange={(e) => setAdjTds(Number(e.target.value))}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Advance Recovery (₹)</Label>
              <Input
                type="number"
                min={0}
                value={adjAdvance}
                onChange={(e) => setAdjAdvance(Number(e.target.value))}
                className="mt-1"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSelectedEntry(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={savingAdj}
              className="bg-brand-600 hover:bg-brand-500 text-white"
            >
              {savingAdj ? "Updating..." : "Save Adjustments"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}


/** Live "this many days off → this much LOP" under the pay rule, while HR types the days off. */
function RuleHint({ rule, daysOff }: { rule: any; daysOff: string }) {
  const d = daysOff === "" ? null : Number(daysOff);
  const res = d == null || !Number.isFinite(d) ? null : lopFromDaysOff({ rule: rule.rule, paidOffsPerMonth: rule.paidOffsPerMonth, payOffDays: rule.payOffDays, offsReplaceWeekly: rule.offsReplaceWeekly }, { ...rule, daysOff: d });
  const what =
    rule.rule === "PAID_OFFS"
      ? `${rule.allowed} day(s) off this month are free${rule.offsReplaceWeekly ? " (they replace the weekly off — count Sundays not worked too)" : " (on top of the weekly off — do not count weekly offs)"}; the rest are cut.`
      : `No work, no pay: every day off is cut${rule.payOffDays ? "; weekly offs and holidays are still paid — do not count them" : ", and the month's " + rule.offDays + " weekly off / holiday days are unpaid too"}.`;
  return (
    <div id="adj-rule-hint" className="rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-xs text-slate-700">
      <p>Attendance is not tracked, so enter the days this person did not work. {what}</p>
      {res && <p className="mt-1 font-semibold" id="adj-rule-lop">Loss of pay: {res.lop} day(s)</p>}
    </div>
  );
}
