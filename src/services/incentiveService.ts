import mongoose from "mongoose";
import { planIncentiveLines } from "./payoutPlanService";
import { IncentiveScheme } from "@/models/IncentiveScheme";
import { IncentiveLedger } from "@/models/IncentiveLedger";
import { Sale } from "@/models/Sale";
import { User } from "@/models/User";
import { PayrollRun } from "@/models/PayrollRun";
import { PayrollEntry } from "@/models/PayrollEntry";
import { Setting } from "@/models/Setting";
import { Dealer } from "@/models/Dealer";
import { Distributor } from "@/models/Distributor";
import { EmployeeTarget } from "@/models/Hr";
import { computeIncentives } from "./incentiveEngine";
import { applyCalc, ensureSnapshotSetup, runPayslip } from "./payrollCalc";
import { periodOf, periodsBetween } from "@/lib/period";
import { UserRole, EMPLOYEE_ROLES } from "@/types";

export interface RecalcOptions {
  /**
   * Push the new incentive figures into any open (DRAFT / UNDER_REVIEW)
   * payroll run for the same month, so payouts update automatically.
   * Approved and locked runs are never touched.
   */
  syncPayroll?: boolean;
}

/**
 * Recalculate and persist the IncentiveLedger of the given employees for the
 * IST month containing `date`. Locked ledgers (paid out in a locked payroll
 * run) are left untouched.
 */
export async function recalculateIncentivesForPeriod(
  employeeIds: Array<string | mongoose.Types.ObjectId>,
  date: Date,
  options: RecalcOptions = { syncPayroll: true }
): Promise<void> {
  const { period, start: periodStart, end: periodEnd } = periodOf(date);

  // Everything the calculation reads is loaded at once, for all the employees together
  // (one network wait instead of several per person).
  const ids = employeeIds.filter(Boolean).map((e) => new mongoose.Types.ObjectId(String(e)));
  const [activeSchemes, monthSales, dealersHired, distsHired, targets, planLines, employees, ledgers] = await Promise.all([
    IncentiveScheme.find({
      status: { $in: ["ACTIVE", "EXPIRED"] },
      validFrom: { $lte: periodEnd },
      validTo: { $gte: periodStart },
    }).lean(),
    Sale.find({
      saleDate: { $gte: periodStart, $lte: periodEnd },
      status: "DELIVERED",
    })
      .select("saleCode saleDate soldBy asmAtSale vehicle dealer priceBreakdown.exShowroom totalAmount status")
      .populate("vehicle", "model")
      .lean(),
    Dealer.find({ recruitedBy: { $in: ids }, status: "ACTIVE", onboardingDate: { $gte: periodStart, $lte: periodEnd } }).select("recruitedBy tier dealerCode").lean(),
    Distributor.find({ recruitedBy: { $in: ids }, status: "ACTIVE", onboardingDate: { $gte: periodStart, $lte: periodEnd } }).select("recruitedBy distributorCode").lean(),
    EmployeeTarget.find({ employee: { $in: ids }, period }).lean(),
    // Joykali payout structure (activation benefit + target incentive) for ASMs / FSEs.
    planIncentiveLines(employeeIds.filter(Boolean), period),
    User.find({ _id: { $in: ids } }).select("employeeCode name role reportsTo").lean(),
    IncentiveLedger.find({ employee: { $in: ids }, period }).select("employee isLocked").lean(),
  ]);
  const employeeOf = new Map((employees as any[]).map((e) => [String(e._id), e]));
  const lockedFor = new Set((ledgers as any[]).filter((l) => l.isLocked).map((l) => String(l.employee)));

  const formattedSales = monthSales.map((s: any) => ({
    _id: String(s._id),
    saleCode: s.saleCode,
    saleDate: s.saleDate,
    soldBy: String(s.soldBy),
    asmAtSale: s.asmAtSale ? String(s.asmAtSale) : null,
    modelId: String(s.vehicle?.model || ""),
    dealerId: s.dealer ? String(s.dealer) : null,
    exShowroom: s.priceBreakdown?.exShowroom || 0,
    totalAmount: s.totalAmount || 0,
    status: s.status,
  }));

  // Monthly facts for the recruitment and target-commission rules.
  const recruitsOf = (id: string) => {
    const mine = (dealersHired as any[]).filter((d) => String(d.recruitedBy) === id);
    const dists = (distsHired as any[]).filter((d) => String(d.recruitedBy) === id);
    return {
      dealers: mine.filter((d) => d.tier !== "SUB_DEALER").length,
      subDealers: mine.filter((d) => d.tier === "SUB_DEALER").length,
      distributors: dists.length,
      codes: [...mine.map((d) => d.dealerCode), ...dists.map((d) => d.distributorCode)],
    };
  };
  const targetOf = (id: string) => {
    const t: any = (targets as any[]).find((x) => String(x.employee) === id);
    return t ? t.targetUnits : null;
  };

  const updated: mongoose.Types.ObjectId[] = [];
  const writes: Array<Promise<unknown>> = [];

  for (const empId of [...new Set(employeeIds.filter(Boolean).map(String))]) {
    const employee: any = employeeOf.get(empId);
    if (!employee) continue;
    if (lockedFor.has(empId)) continue;

    const output = computeIncentives(
      {
        _id: String(employee._id),
        employeeCode: employee.employeeCode,
        name: employee.name,
        role: employee.role as UserRole,
        reportsTo: employee.reportsTo ? String(employee.reportsTo) : null,
      },
      formattedSales,
      activeSchemes,
      periodStart,
      periodEnd,
      { recruits: recruitsOf(String(employee._id)), monthTargetUnits: targetOf(String(employee._id)) }
    );

    const breakdownItems: any[] = [];
    const countedSales = new Set<string>();
    for (const sc of output.schemes) {
      for (const r of sc.rulesBreakdown) {
        breakdownItems.push({
          schemeId: new mongoose.Types.ObjectId(sc.schemeId),
          schemeName: sc.schemeName,
          ruleType: r.ruleType,
          unitsCount: r.qualifyingUnits,
          revenueCount: r.qualifyingRevenue,
          earnedAmount: r.earnedAmount,
          description: r.description,
        });
        // A sale that qualifies under several rules is still one unit.
        r.qualifyingSaleCodes.forEach((c) => countedSales.add(c));
      }
    }

    const fromPlan = planLines.get(String(employee._id)) || [];
    breakdownItems.push(...fromPlan);
    const planTotal = fromPlan.reduce((t: number, l: any) => t + l.earnedAmount, 0);

    // each person's ledger is a separate document: save them all together
    writes.push(IncentiveLedger.findOneAndUpdate(
      { employee: employee._id, period },
      {
        employee: employee._id,
        period,
        totalEarned: output.totalIncentiveEarned + planTotal,
        totalUnits: countedSales.size,
        breakdown: breakdownItems,
        isLocked: false,
        calculatedAt: new Date(),
      },
      { upsert: true, new: true }
    ).exec());
    updated.push(employee._id as mongoose.Types.ObjectId);
  }
  await Promise.all(writes);

  if (options.syncPayroll !== false && updated.length > 0) {
    await syncOpenPayrollIncentives(period, updated);
  }
}

/**
 * Recalculate every active employee's ledger for each month a scheme covers,
 * up to the current month. Used when a scheme is approved or archived.
 */
export async function recalculateForScheme(scheme: {
  validFrom: Date;
  validTo: Date;
}): Promise<string[]> {
  const now = new Date();
  const to = scheme.validTo < now ? scheme.validTo : now;
  if (scheme.validFrom > to) return [];
  const employees = await User.find({ status: "ACTIVE", role: { $in: [...EMPLOYEE_ROLES] } }, { _id: 1 }).lean();
  const ids = employees.map((e: any) => e._id);
  const periods = periodsBetween(scheme.validFrom, to);
  for (const p of periods) {
    await recalculateIncentivesForPeriod(ids, p.start);
  }
  return periods.map((p) => p.period);
}

/**
 * Re-price the incentive line of open payroll entries for a month from the
 * latest ledger, keeping any manual adjustments, LOP and TDS already entered.
 */
export async function syncOpenPayrollIncentives(
  period: string,
  employeeIds: mongoose.Types.ObjectId[]
): Promise<number> {
  const [year, month] = period.split("-").map(Number);
  const run = await PayrollRun.findOne({
    year,
    month,
    status: { $in: ["DRAFT", "UNDER_REVIEW"] },
  });
  if (!run) return 0;

  const entries = await PayrollEntry.find({
    payrollRun: run._id,
    employee: { $in: employeeIds },
  });

  const ledgerOf = new Map(
    ((await IncentiveLedger.find({ employee: { $in: entries.map((e) => e.employee) }, period }).lean()) as any[]).map((l) => [String(l.employee), l]),
  );
  const saves: Array<Promise<unknown>> = [];
  for (const entry of entries) {
    const ledger: any = ledgerOf.get(String(entry.employee));
    await ensureSnapshotSetup(entry);
    const calc = runPayslip(entry.salaryStructureSnapshot, {
      workingDays: entry.workingDays,
      lopDays: entry.lopDays,
      incentives: ledger?.totalEarned || 0,
      incentiveBreakdown: (ledger?.breakdown || []).map((b: any) => ({
        schemeId: String(b.schemeId),
        schemeName: b.schemeName,
        amount: b.earnedAmount,
      })),
      adjustments: entry.adjustments || [],
      tds: entry.deductions?.tds || 0,
      advanceRecovery: entry.deductions?.advanceRecovery || 0,
    });
    applyCalc(entry, calc);
    saves.push(entry.save());
  }
  await Promise.all(saves);

  const all = await PayrollEntry.find({ payrollRun: run._id }).lean();
  run.totals = {
    totalGross: all.reduce((s, e) => s + e.grossPay, 0),
    totalDeductions: all.reduce((s, e) => s + e.totalDeductions, 0),
    totalNet: all.reduce((s, e) => s + e.netPay, 0),
    totalEmployees: all.length,
  };
  await run.save();
  return entries.length;
}

/**
 * Who appointed a partner, for recruitment incentives: an active FSE or ASM.
 * Returns null for an empty value; throws for anyone else.
 */
export async function resolveRecruiter(id: unknown): Promise<mongoose.Types.ObjectId | null> {
  if (id === undefined || id === null || id === "") return null;
  if (!mongoose.isValidObjectId(id)) throw Object.assign(new Error("Choose who appointed this partner"), { status: 400 });
  const u: any = await User.findById(id).select("role status").lean();
  if (!u || !["FEC", "ASM"].includes(u.role)) throw Object.assign(new Error("Only an FSE or ASM can be credited with appointing a partner"), { status: 400 });
  return u._id;
}

/** Re-run the month's incentives for the employees credited with appointing a partner. */
export async function recalcRecruitment(recruiters: Array<unknown>, onboardingDate: Date | string | null | undefined) {
  const ids = [...new Set(recruiters.filter(Boolean).map(String))];
  if (!ids.length || !onboardingDate) return;
  // an ASM paid on the team's dealers (payout structure) is recalculated too
  const managers = await User.find({ _id: { $in: ids } }).select("reportsTo").lean();
  const all = [...new Set([...ids, ...managers.map((m: any) => (m.reportsTo ? String(m.reportsTo) : "")).filter(Boolean)])];
  await recalculateIncentivesForPeriod(all, new Date(onboardingDate));
}
