import { PayrollRun, IPayrollRun } from "@/models/PayrollRun";
import { planFor } from "./payoutPlanService";
import { taForMonth } from "./payoutPlanEngine";
import { PayrollEntry, IPayrollEntry } from "@/models/PayrollEntry";
import { User } from "@/models/User";
import { lopFromDaysOff, type PayRuleConfig } from "@/lib/attendance";
import { SalaryStructure } from "@/models/SalaryStructure";
import { IncentiveLedger } from "@/models/IncentiveLedger";
import { Setting } from "@/models/Setting";
import { generatePayrollRunCode, generatePayslipCode } from "@/lib/codeGenerator";
import { legacyFields } from "./salaryTemplateEngine";
import { setupFor } from "./salaryTemplateService";
import { applyCalc, ensureSnapshotSetup, monthLines, runPayslip } from "./payrollCalc";
import { recalculateIncentivesForPeriod } from "./incentiveService";
import { periodFor } from "@/lib/period";
import { withTransaction } from "@/lib/db";
import { JWTPayload, EMPLOYEE_ROLES } from "@/types";
import { rupeesToPaise } from "@/lib/money";
import { hrClaimsFor, hrLoansFor, hrPayrollInputs, settleHrOnPayrollLock, staffNotesFor } from "./hrMoneyService";
import { hrSettings, monthAttendanceMany } from "./hrService";
import mongoose from "mongoose";

/** Payroll lines for staff credit / debit notes (not wages for PF / ESI). */
function noteLines(notes: Array<{ id: any; code: string; kind: string; reason: string; due: number }>, by: mongoose.Types.ObjectId) {
  return notes.map((n) => ({
    amount: n.kind === "CREDIT" ? n.due : -n.due,
    reason: `${n.kind === "CREDIT" ? "Credit" : "Debit"} note ${n.code} · ${n.reason}`,
    addedBy: by,
    addedAt: new Date(),
    auto: true,
    wage: false,
    note: n.id,
  }));
}

/**
 * Work out the payslip with the notes; a debit note bigger than what is left of the month's pay is
 * cut to fit (newest first) and the rest waits for the next payroll.
 */
function withNotes(compute: (adjustments: any[]) => ReturnType<typeof runPayslip>, base: any[], lines: any[]) {
  let calc = compute([...base, ...lines]);
  let short = calc.totalDeductions - calc.grossPay;
  if (short > 0) {
    lines = lines.map((l) => ({ ...l }));
    for (let i = lines.length - 1; i >= 0 && short > 0; i--) {
      if (lines[i].amount >= 0) continue;
      const cut = Math.min(-lines[i].amount, short);
      lines[i].amount += cut;
      short -= cut;
    }
    lines = lines.filter((l) => l.amount !== 0);
    calc = compute([...base, ...lines]);
  }
  return { calc, lines };
}

/** hrAuto.notes: what each note wants (due) and what this payslip settles (amount). */
const noteRecord = (notes: any[], lines: any[]) =>
  notes.map((n) => ({ id: n.id, code: n.code, kind: n.kind, reason: n.reason, due: n.due, amount: Math.abs(lines.find((l) => String(l.note) === String(n.id))?.amount || 0) }));

/** The rule config stored on a payroll entry (hrAuto.payRule) as the attendance lib wants it. */
function ruleConfigOf(r: any): PayRuleConfig {
  return { rule: r.rule, paidOffsPerMonth: r.paidOffsPerMonth, payOffDays: r.payOffDays, offsReplaceWeekly: r.offsReplaceWeekly };
}

/** Bad input from the payroll screens (answered with 400). */
export class PayrollInputError extends Error {
  status = 400;
}

/**
 * Who could get a payslip for a month: everyone active on the payroll, with whether they are
 * left out of this month's run (and why), plus the people marked "not on payroll".
 */
export async function payslipCandidates(year: number, month: number) {
  const run: any = await PayrollRun.findOne({ year, month }).select("status skipped runCode").lean();
  const skipped = new Map((run?.skipped || []).map((x: any) => [String(x.employee), x]));
  const [staff, notOnPayroll] = await Promise.all([
    User.find({ status: "ACTIVE", role: { $in: [...EMPLOYEE_ROLES] }, payrollExcluded: { $ne: true } }).select("name employeeCode designation role").sort({ name: 1 }).lean(),
    User.find({ status: "ACTIVE", role: { $in: [...EMPLOYEE_ROLES] }, payrollExcluded: true }).select("name employeeCode designation payrollExcludedReason").sort({ name: 1 }).lean(),
  ]);
  return {
    run: run ? { _id: run._id, status: run.status, runCode: run.runCode } : null,
    staff: (staff as any[]).map((e) => {
      const s: any = skipped.get(String(e._id));
      return { _id: e._id, name: e.name, employeeCode: e.employeeCode, designation: e.designation || "", role: e.role, payslip: !s, reason: s?.reason || "" };
    }),
    notOnPayroll,
  };
}

/** Replace a run's no-payslip list in one go and rebuild the run (manual changes of the others are kept). */
export async function setPayslipList(runId: string, user: JWTPayload, skip: Array<{ employeeId: string; reason: string }>) {
  if (!mongoose.isValidObjectId(runId)) throw new PayrollInputError("Payroll run not found");
  const run = await PayrollRun.findById(runId).select("year month status notes").lean();
  if (!run) throw new PayrollInputError("Payroll run not found");
  if (run.status === "LOCKED") throw new PayrollInputError("This payroll run is locked");
  return generateDraftPayrollRun(run.year, run.month, user, run.notes, skip);
}

export async function generateDraftPayrollRun(
  year: number,
  month: number,
  user: JWTPayload,
  notes?: string,
  /** Who gets NO payslip this month (with why). Given = the whole list for the month; omitted = keep the run's list. */
  skip?: Array<{ employeeId: string; reason: string }>
): Promise<IPayrollRun> {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error("Month must be between 1 and 12");
  }
  let skipList: Array<{ employee: mongoose.Types.ObjectId; name: string; employeeCode?: string; reason: string; byName: string; at: Date }> | null = null;
  if (skip) {
    const seen = new Set<string>();
    for (const s of skip) {
      if (!mongoose.isValidObjectId(s.employeeId)) throw new PayrollInputError("Unknown employee in the no-payslip list");
      if (String(s.reason || "").trim().length < 3) throw new PayrollInputError("Say why each person unticked gets no payslip this month");
      seen.add(String(s.employeeId));
    }
    const people: any[] = await User.find({ _id: { $in: [...seen].map((x) => new mongoose.Types.ObjectId(x)) } }).select("name employeeCode").lean();
    const byId = new Map(people.map((p) => [String(p._id), p]));
    skipList = skip
      .filter((s, i) => skip.findIndex((x) => String(x.employeeId) === String(s.employeeId)) === i)
      .map((s) => {
        const p = byId.get(String(s.employeeId));
        if (!p) throw new PayrollInputError("Unknown employee in the no-payslip list");
        return { employee: p._id, name: p.name, employeeCode: p.employeeCode, reason: String(s.reason).trim().slice(0, 200), byName: user.name, at: new Date() };
      });
  }
  const { period, start: periodStart, daysInMonth } = periodFor(year, month);

  // Refresh incentive ledgers first, outside the payroll transaction, so the
  // run is generated from up-to-date figures (and the transaction stays short).
  const activeForRecalc = await User.find({ status: "ACTIVE", role: { $in: [...EMPLOYEE_ROLES] } }, { _id: 1 }).lean();
  await recalculateIncentivesForPeriod(
    activeForRecalc.map((e: any) => e._id),
    periodStart,
    { syncPayroll: false }
  );

  return await withTransaction(async (session) => {
    const runCode = generatePayrollRunCode(year, month);
    const existingRun = await PayrollRun.findOne({ year, month }).session(session ?? null);

    if (existingRun && existingRun.status === "LOCKED") {
      throw new Error(`Payroll run for ${runCode} is LOCKED and cannot be regenerated`);
    }

    // Salary columns and PF / ESI / PT options in force for this month.
    const setup = await setupFor(period);

    // Fetch active employees
    // Employees only — distributor logins are external partners, not on payroll.
    // Left out: staff not on the payroll (Employees → HR) and anyone skipped for this month.
    const skippedIds = new Set((skipList ?? existingRun?.skipped ?? []).map((x: any) => String(x.employee)));
    const employees = (await User.find({ status: "ACTIVE", role: { $in: [...EMPLOYEE_ROLES] }, payrollExcluded: { $ne: true } }).session(session ?? null).lean()).filter((e: any) => !skippedIds.has(String(e._id)));
    const periodEnd = periodFor(year, month).end;

    // Create or find PayrollRun
    let payrollRun = existingRun;
    if (!payrollRun) {
      const createdRuns = await PayrollRun.create(
        [
          {
            runCode,
            month,
            year,
            status: "DRAFT",
            createdBy: new mongoose.Types.ObjectId(user.userId),
            notes,
          },
        ],
        { session }
      );
      payrollRun = createdRuns[0];
    } else {
      payrollRun.status = "DRAFT";
      payrollRun.approvals = [];
      payrollRun.approvedBy = undefined;
      payrollRun.approvedAt = undefined;
      payrollRun.notes = notes || payrollRun.notes;
    }
    if (skipList) {
      // keep who / when for people already on the list with the same reason
      const before = new Map((existingRun?.skipped || []).map((x: any) => [String(x.employee), x]));
      payrollRun.skipped = skipList.map((s) => {
        const b: any = before.get(String(s.employee));
        return b && b.reason === s.reason ? { employee: b.employee, name: b.name, employeeCode: b.employeeCode, reason: b.reason, byName: b.byName, at: b.at } : s;
      }) as any;
    }
    const includedEmployees: mongoose.Types.ObjectId[] = [];

    let totalGrossPaise = 0;
    let totalDeductionsPaise = 0;
    let totalNetPaise = 0;

    // Everything the loop reads is loaded up front, once for all employees: one query per
    // collection instead of several per person (each is a network round trip to the database).
    const empIds = employees.map((e: any) => e._id);
    const structs: any[] = await SalaryStructure.find({
      employee: { $in: empIds },
      status: { $in: ["APPROVED", "SUPERSEDED", null] },
      effectiveFrom: { $lte: periodEnd },
    })
      .session(session ?? null)
      .sort({ effectiveFrom: -1, createdAt: -1 })
      .lean();
    // The approved structure in force for this month (effective-dated, so
    // re-running an old month uses the salary that applied then): the first per employee.
    const structOf = new Map<string, any>();
    for (const st of structs) if (!structOf.has(String(st.employee))) structOf.set(String(st.employee), st);
    const ledgerOf = new Map<string, any>(
      ((await IncentiveLedger.find({ employee: { $in: empIds }, period }).session(session ?? null).lean()) as any[]).map((l) => [String(l.employee), l]),
    );
    const entryOf = new Map<string, any>(
      ((await PayrollEntry.find({ payrollRun: payrollRun._id, employee: { $in: empIds } }).session(session ?? null)) as any[]).map((x) => [String(x.employee), x]),
    );
    const [attList, hrCfg, allClaims, allLoans, allNotes] = await Promise.all([
      monthAttendanceMany(empIds, period),
      hrSettings(),
      hrClaimsFor(empIds, period),
      hrLoansFor(empIds, period),
      staffNotesFor(empIds, period),
    ]);
    const mineOf = (list: any[], id: any) => list.filter((x) => String(x.employee) === String(id));
    const attOf = new Map(attList.map((a) => [String((a.employee as any)._id), a]));
    const planOf = new Map<string, Awaited<ReturnType<typeof planFor>>>();

    for (const emp of employees) {
      const salaryStruct = structOf.get(String(emp._id));
      if (!salaryStruct) continue;

      // Incentive ledger for this period
      const ledger = ledgerOf.get(String(emp._id));

      const incentiveEarned = ledger ? ledger.totalEarned : 0;
      const incentiveBreakdown = (ledger?.breakdown || []).map((b: any) => ({
        schemeId: b.schemeId,
        schemeName: b.schemeName,
        amount: b.earnedAmount,
      }));

      // Check existing entry to retain manual adjustments if regenerating
      const existingEntry = entryOf.get(String(emp._id));

      const workingDays = existingEntry?.workingDays || daysInMonth;
      // HR feeds: attendance loss of pay, approved overtime, approved claims, loan / advance EMIs.
      const earningsFull = monthLines(salaryStruct, setup);
      const hr = await hrPayrollInputs(emp, period, legacyFields(earningsFull), emp.role, { att: attOf.get(String(emp._id)), cfg: hrCfg, claims: mineOf(allClaims, emp._id), loans: mineOf(allLoans, emp._id) });
      const manualLop = existingEntry?.hrAuto?.lopFromAttendance ? 0 : existingEntry?.lopDays || 0;
      // no attendance but a pay rule: HR's days off (kept across regenerations) go through the rule
      const daysOff: number | null = hr.manualRule ? (existingEntry?.daysOff ?? null) : null;
      const ruleCalc = hr.manualRule ? lopFromDaysOff(ruleConfigOf(hr.manualRule), { ...hr.manualRule, daysOff: daysOff ?? 0 }) : null;
      const lopDays = hr.lopDays != null ? hr.lopDays : ruleCalc ? ruleCalc.lop : manualLop;
      const manualAdjustments = (existingEntry?.adjustments || []).filter((a: any) => !a.auto);
      const systemUser = new mongoose.Types.ObjectId(user.userId);
      const autoAdjustments = [
        ...(hr.otPay > 0 ? [{ amount: hr.otPay, reason: `Overtime ${(hr.otMinutes / 60).toFixed(1)} h (approved)`, addedBy: systemUser, addedAt: new Date(), auto: true }] : []),
        ...hr.claims.map((c) => ({ amount: c.amount, reason: `Reimbursement ${c.code}`, addedBy: systemUser, addedAt: new Date(), auto: true })),
      ];
      // Travel allowance from the payout structure (cut for unpaid days; not ESI wages).
      if (!planOf.has(emp.role)) planOf.set(emp.role, await planFor(emp.role, period));
      const plan = planOf.get(emp.role);
      if (plan && plan.ta > 0) {
        const ta = taForMonth(plan.ta, workingDays, lopDays);
        if (ta > 0) autoAdjustments.push({ amount: ta, reason: "Travel allowance (TA)", addedBy: systemUser, addedAt: new Date(), auto: true, wage: false } as any);
      }
      const adjustments = [...manualAdjustments, ...autoAdjustments];
      const tds = existingEntry?.deductions?.tds || 0;
      const loanRecovery = hr.loans.reduce((s, l) => s + l.amount, 0);
      const advanceRecovery = hr.loans.length ? loanRecovery : existingEntry?.hrAuto?.loans?.length ? 0 : existingEntry?.deductions?.advanceRecovery || 0;

      const snapshot = {
        ...salaryStruct,
        setup: { source: setup.source, templateId: setup.templateId, earnings: earningsFull, deductions: setup.components.filter((c) => c.kind === "DEDUCTION"), statutory: setup.statutory },
      };
      const notes = mineOf(allNotes, emp._id).map((n: any) => ({ id: n._id, code: n.code, kind: n.kind, reason: n.reason, due: n.balance }));
      const fitted = withNotes((adj) => runPayslip(snapshot, { workingDays, lopDays, incentives: incentiveEarned, incentiveBreakdown, adjustments: adj, tds, advanceRecovery }), adjustments, noteLines(notes, systemUser));
      const calc = fitted.calc;
      adjustments.push(...fitted.lines);

      const payslipCode = generatePayslipCode(year, month, emp.employeeCode);

      await PayrollEntry.findOneAndUpdate(
        { payrollRun: payrollRun._id, employee: emp._id },
        {
          payrollRun: payrollRun._id,
          employee: emp._id,
          payslipCode,
          salaryStructureSnapshot: snapshot,
          workingDays: calc.workingDays,
          lopDays: calc.lopDays,
          daysOff,
          paidDays: calc.paidDays,
          earnings: calc.earnings,
          deductions: calc.deductions,
          earningLines: calc.earningLines,
          deductionLines: calc.deductionLines,
          employer: calc.employer,
          pfWage: calc.pfWage,
          esiWage: calc.esiWage,
          adjustments,
          hrAuto: {
            lopFromAttendance: hr.lopDays != null,
            attendance: hr.attendance,
            payRule: hr.manualRule ? { ...hr.manualRule, ...ruleCalc, entered: daysOff != null } : null,
            otMinutes: hr.otMinutes,
            otPay: hr.otPay,
            claims: hr.claims,
            loans: hr.loans,
            notes: noteRecord(notes, fitted.lines),
          },
          grossPay: calc.grossPay,
          totalDeductions: calc.totalDeductions,
          netPay: calc.netPay,
        },
        { upsert: true, new: true, session }
      );

      totalGrossPaise += calc.grossPay;
      totalDeductionsPaise += calc.totalDeductions;
      totalNetPaise += calc.netPay;
      includedEmployees.push(emp._id as mongoose.Types.ObjectId);
    }

    // Drop entries of employees who left / lost their salary structure since
    // the last generation, so totals and payslips match the current roster.
    await PayrollEntry.deleteMany(
      { payrollRun: payrollRun._id, employee: { $nin: includedEmployees } },
      { session }
    );

    payrollRun.totals = {
      totalGross: totalGrossPaise,
      totalDeductions: totalDeductionsPaise,
      totalNet: totalNetPaise,
      totalEmployees: includedEmployees.length,
    };
    await payrollRun.save({ session });

    return payrollRun;
  });
}

export async function adjustPayrollEntry(
  entryId: string,
  data: {
    workingDays?: number;
    lopDays?: number;
    /** Days off taken, for someone on a pay rule whose attendance is not tracked: LOP follows from the rule. */
    daysOff?: number;
    adjustment?: { amount: number; reason: string }; // amount in rupees
    tds?: number; // rupees
    advanceRecovery?: number; // rupees
  },
  user: JWTPayload
): Promise<IPayrollEntry> {
  return await withTransaction(async (session) => {
    const entry = await PayrollEntry.findById(entryId).session(session ?? null);
    if (!entry) throw new Error("Payroll entry not found");

    const run = await PayrollRun.findById(entry.payrollRun).session(session ?? null);
    if (!run) throw new Error("Payroll run not found");
    if (run.status === "LOCKED") {
      throw new Error("Cannot modify an entry in a LOCKED payroll run");
    }

    const workingDays = data.workingDays ?? entry.workingDays;
    if (data.lopDays !== undefined && data.lopDays < 0) {
      throw new Error("LOP days cannot be negative");
    }
    let lopDays = data.lopDays ?? entry.lopDays;
    const rule: any = (entry.hrAuto as any)?.payRule;
    if (data.daysOff !== undefined) {
      if (!rule) throw new PayrollInputError("This employee's loss-of-pay days come from attendance or are entered directly");
      const d = Number(data.daysOff);
      if (!Number.isFinite(d) || d < 0 || d > rule.monthDays || (d * 2) % 1) throw new PayrollInputError(`Days off: 0 to ${rule.monthDays}, in half days`);
      const r = lopFromDaysOff(ruleConfigOf(rule), { ...rule, daysOff: d });
      lopDays = r.lop;
      entry.daysOff = d;
      entry.hrAuto = { ...(entry.hrAuto as any), payRule: { ...rule, ...r, entered: true } };
      entry.markModified("hrAuto");
    }

    const adjustments = [...(entry.adjustments || [])];
    // TA follows the paid days: re-work it when working / LOP days change.
    const taIdx = adjustments.findIndex((a: any) => a.auto && a.reason === "Travel allowance (TA)");
    if (taIdx >= 0) {
      const emp: any = await User.findById(entry.employee).select("role").session(session ?? null).lean();
      const plan = await planFor(emp?.role, `${run.year}-${String(run.month).padStart(2, "0")}`);
      const ta = plan ? taForMonth(plan.ta, workingDays, lopDays) : 0;
      if (ta > 0) adjustments[taIdx] = { ...(adjustments[taIdx] as any).toObject?.() ?? adjustments[taIdx], amount: ta } as any;
      else adjustments.splice(taIdx, 1);
    }
    if (data.adjustment && data.adjustment.amount !== 0) {
      adjustments.push({
        amount: rupeesToPaise(data.adjustment.amount),
        reason: data.adjustment.reason,
        addedBy: new mongoose.Types.ObjectId(user.userId),
        addedAt: new Date(),
      });
    }

    // staff note lines are re-fitted to the new figures below
    const base = adjustments.filter((a: any) => !a.note);
    const notes: any[] = (entry.hrAuto as any)?.notes || [];
    const tdsPaise = data.tds !== undefined ? rupeesToPaise(data.tds) : entry.deductions.tds;
    const advanceRecoveryPaise =
      data.advanceRecovery !== undefined
        ? rupeesToPaise(data.advanceRecovery)
        : entry.deductions.advanceRecovery;

    await ensureSnapshotSetup(entry, session);
    const compute = (adj: any[]) =>
      runPayslip(entry.salaryStructureSnapshot, {
        workingDays,
        lopDays,
        incentives: entry.earnings.incentives,
        incentiveBreakdown: entry.earnings.incentiveBreakdown.map((b) => ({
          schemeId: String(b.schemeId),
          schemeName: b.schemeName,
          amount: b.amount,
        })),
        adjustments: adj,
        tds: tdsPaise,
        advanceRecovery: advanceRecoveryPaise,
      });
    const fitted = withNotes(compute, base, noteLines(notes, new mongoose.Types.ObjectId(user.userId)));
    const calc = fitted.calc;

    applyCalc(entry, calc);
    entry.adjustments = [...base, ...fitted.lines] as any;
    if (notes.length) {
      entry.hrAuto = { ...(entry.hrAuto as any), notes: noteRecord(notes, fitted.lines) };
      entry.markModified("hrAuto");
    }
    await entry.save({ session });

    // Recalculate run totals
    const allEntries = await PayrollEntry.find({ payrollRun: run._id }).session(session ?? null);
    run.totals = {
      totalGross: allEntries.reduce((s, e) => s + e.grossPay, 0),
      totalDeductions: allEntries.reduce((s, e) => s + e.totalDeductions, 0),
      totalNet: allEntries.reduce((s, e) => s + e.netPay, 0),
      totalEmployees: allEntries.length,
    };
    // Changing any figure invalidates every signature collected so far.
    if (run.status === "APPROVED" || run.status === "UNDER_REVIEW" || (run.approvals?.length ?? 0) > 0) {
      run.status = "DRAFT";
      run.approvals = [];
      run.approvedBy = undefined;
      run.approvedAt = undefined;
    }
    await run.save({ session });

    return entry;
  });
}

/**
 * Leave an employee out of this month's run (no payslip, nothing paid, no advance recovered and no
 * claim / note settled — they all wait for the next payroll), or bring them back.
 */
export async function skipPayrollEmployee(runId: string, employeeId: string, user: JWTPayload, input: { include?: boolean; reason?: string }) {
  if (!mongoose.isValidObjectId(runId) || !mongoose.isValidObjectId(employeeId)) throw new Error("Not found");
  const run = await PayrollRun.findById(runId);
  if (!run) throw new Error("Payroll run not found");
  if (run.status === "LOCKED") throw new Error("This payroll run is locked");
  const list = run.skipped || [];
  if (input.include) {
    if (!list.some((x) => String(x.employee) === employeeId)) throw new Error("This employee is not skipped");
    run.skipped = list.filter((x) => String(x.employee) !== employeeId) as any;
    await run.save();
    // Rebuild the run so their payslip is made again (others keep their manual changes).
    return generateDraftPayrollRun(run.year, run.month, user, run.notes);
  }
  const reason = String(input.reason || "").trim();
  if (reason.length < 3) throw new Error("Say why this employee gets no payslip this month");
  if (list.some((x) => String(x.employee) === employeeId)) throw new Error("Already skipped");
  const emp: any = await User.findById(employeeId).select("name employeeCode").lean();
  if (!emp) throw new Error("Employee not found");
  return withTransaction(async (session) => {
    const r = await PayrollRun.findById(runId).session(session ?? null);
    r!.skipped = [...(r!.skipped || []), { employee: emp._id, name: emp.name, employeeCode: emp.employeeCode, reason, byName: user.name, at: new Date() }] as any;
    await PayrollEntry.deleteOne({ payrollRun: r!._id, employee: emp._id }, { session });
    const all = await PayrollEntry.find({ payrollRun: r!._id }).session(session ?? null);
    r!.totals = {
      totalGross: all.reduce((s, e) => s + e.grossPay, 0),
      totalDeductions: all.reduce((s, e) => s + e.totalDeductions, 0),
      totalNet: all.reduce((s, e) => s + e.netPay, 0),
      totalEmployees: all.length,
    };
    // the figures changed: signatures collected so far no longer hold
    if (r!.status !== "DRAFT" || (r!.approvals?.length ?? 0) > 0) {
      r!.status = "DRAFT";
      r!.approvals = [];
      r!.approvedBy = undefined;
      r!.approvedAt = undefined;
    }
    await r!.save({ session });
    return r!;
  });
}

/**
 * Kept for older callers; approval now always goes through the two-signature
 * workflow (Business Head, then Managing Partner).
 */
export async function approvePayrollRun(runId: string, user: JWTPayload) {
  const { signApproval } = await import("./approvalService");
  return signApproval("payroll", runId, user, "APPROVED");
}

export async function lockPayrollRun(
  runId: string,
  user: JWTPayload
): Promise<IPayrollRun> {
  const locked = await withTransaction(async (session) => {
    const run = await PayrollRun.findById(runId).session(session ?? null);
    if (!run) throw new Error("Payroll run not found");
    if (run.status === "LOCKED") throw new Error("Payroll run is already locked");
    // Workflow is DRAFT -> APPROVED -> LOCKED; locking an unapproved run would
    // let payslips be finalised without the Managing Partner's sign-off.
    if (run.status !== "APPROVED") {
      throw new Error("Payroll run must be APPROVED before it can be locked");
    }

    run.status = "LOCKED";
    run.lockedBy = new mongoose.Types.ObjectId(user.userId);
    run.lockedAt = new Date();
    await run.save({ session });

    // Book loan / advance recoveries and mark reimbursed claims as paid.
    const entries = await PayrollEntry.find({ payrollRun: run._id }).select("employee hrAuto").session(session ?? null).lean();
    await settleHrOnPayrollLock(`${run.year}-${String(run.month).padStart(2, "0")}`, run._id, entries as any, session);

    // Lock all associated IncentiveLedger documents for that period
    const period = `${run.year}-${String(run.month).padStart(2, "0")}`;
    await IncentiveLedger.updateMany(
      { period },
      { $set: { isLocked: true } },
      { session }
    );

    return run;
  });
  // Salaries are now due: tell Accounts (Payments desk).
  const { notifyRoles } = await import("./notificationService");
  await notifyRoles(
    ["ACCOUNTANT"],
    {
      kind: "payment",
      title: `Salaries ready to pay: ${locked.runCode}`,
      body: `Payroll locked — ${locked.totals?.totalEmployees || 0} staff, net ₹${Math.round((locked.totals?.totalNet || 0) / 100).toLocaleString("en-IN")}. Pay it from Accounts → Payments desk.`,
      href: "/accounts",
    },
    user.userId
  );
  return locked;
}

