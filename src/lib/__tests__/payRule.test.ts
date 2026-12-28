import { describe, expect, it } from "vitest";
import { applyPayRule, DayResult, summarizeMonth } from "../attendance";

const day = (status: DayResult["status"], extra: Partial<DayResult> = {}): DayResult => ({
  date: "2026-11-01", status, workedMin: 0, lateMin: 0, earlyMin: 0, otMin: 0, lop: 0, inMin: null, outMin: null, leave: 0, leavePaid: false, presence: 0, ...extra,
});
const P = () => day("PRESENT", { presence: 1 });
const A = () => day("ABSENT", { lop: 1 });
const PL = () => day("LEAVE", { leave: 1, leavePaid: true });
const UL = () => day("LEAVE", { leave: 1, leavePaid: false, lop: 1 });
const OFF = () => day("WEEKLY_OFF");
const HOL = () => day("HOLIDAY");
const LATE = () => day("LATE", { presence: 1, lateMin: 20 });

// 30-day month: 22 present, 3 absent, 1 paid leave, 4 Sundays
const month = [...Array(22).fill(0).map(P), A(), A(), A(), PL(), OFF(), OFF(), OFF(), OFF()];

describe("pay rules for days off", () => {
  it("STANDARD keeps the attendance LOP", () => {
    const s = applyPayRule(summarizeMonth(month), month, { rule: "STANDARD" });
    expect(s.lop).toBe(3);
    expect(s.rule).toBe("STANDARD");
  });

  it("NO_WORK_NO_PAY also cuts paid leave, and off days only when told to", () => {
    expect(applyPayRule(summarizeMonth(month), month, { rule: "NO_WORK_NO_PAY", payOffDays: true }).lop).toBe(4);
    const daily = applyPayRule(summarizeMonth(month), month, { rule: "NO_WORK_NO_PAY", payOffDays: false });
    expect(daily.lop).toBe(8);
    expect(daily.ruleLop).toBe(5);
  });

  it("PAID_OFFS forgives the first N days of absence / unpaid leave", () => {
    const s = applyPayRule(summarizeMonth(month), month, { rule: "PAID_OFFS", paidOffsPerMonth: 2 });
    expect(s.paidOffsAllowed).toBe(2);
    expect(s.paidOffsUsed).toBe(2);
    expect(s.lop).toBe(1);
    const fewer = [...Array(25).fill(0).map(P), A(), OFF(), OFF(), OFF(), OFF()];
    const f = applyPayRule(summarizeMonth(fewer), fewer, { rule: "PAID_OFFS", paidOffsPerMonth: 2 });
    expect(f.lop).toBe(0);
    expect(f.paidOffsUsed).toBe(1);
  });

  it("PAID_OFFS covers unpaid leave but not the late-mark cut, and is pro-rated for a mid-month joiner", () => {
    const lates = [LATE(), LATE(), LATE(), UL(), ...Array(26).fill(0).map(P)];
    const s = applyPayRule(summarizeMonth(lates, 3), lates, { rule: "PAID_OFFS", paidOffsPerMonth: 2 });
    expect(s.latePenaltyLop).toBe(0.5);
    expect(s.lop).toBe(0.5);
    const joiner = [...Array(15).fill(0).map(() => day("NOT_JOINED")), ...Array(12).fill(0).map(P), A(), A(), HOL()];
    const j = applyPayRule(summarizeMonth(joiner), joiner, { rule: "PAID_OFFS", paidOffsPerMonth: 2 });
    expect(j.paidOffsAllowed).toBe(1);
    expect(j.lop).toBe(1);
  });

  it("an unknown rule falls back to STANDARD", () => {
    expect(applyPayRule(summarizeMonth(month), month, { rule: "X" as any }).lop).toBe(3);
  });
});
