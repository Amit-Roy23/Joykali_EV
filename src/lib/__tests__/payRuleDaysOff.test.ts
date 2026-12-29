import { describe, expect, it } from "vitest";
import { evaluateDay, ignoresWeeklyOff, lopFromDaysOff, paidOffsAllowance, DEFAULT_SHIFT } from "../attendance";

describe("days off entered by hand (attendance not tracked)", () => {
  const month = { monthDays: 30, inServiceDays: 30, offDays: 4 };
  it("fixed 2 days off: up to 2 free, the rest cut", () => {
    const cfg = { rule: "PAID_OFFS" as const, paidOffsPerMonth: 2 };
    expect(lopFromDaysOff(cfg, { ...month, daysOff: 0 }).lop).toBe(0);
    expect(lopFromDaysOff(cfg, { ...month, daysOff: 2 }).lop).toBe(0);
    expect(lopFromDaysOff(cfg, { ...month, daysOff: 3.5 })).toMatchObject({ lop: 1.5, used: 2, allowed: 2 });
  });
  it("fixed days off are pro-rated for a mid-month joiner", () => {
    expect(paidOffsAllowance(2, 15, 30)).toBe(1);
    expect(paidOffsAllowance(2, 10, 31)).toBe(0.5);
    expect(lopFromDaysOff({ rule: "PAID_OFFS", paidOffsPerMonth: 2 }, { ...month, inServiceDays: 15, daysOff: 2 }).lop).toBe(1);
  });
  it("no work no pay: every day off cut; weekly offs and holidays too when unpaid", () => {
    expect(lopFromDaysOff({ rule: "NO_WORK_NO_PAY" }, { ...month, daysOff: 3 }).lop).toBe(3);
    expect(lopFromDaysOff({ rule: "NO_WORK_NO_PAY", payOffDays: false }, { ...month, daysOff: 3 }).lop).toBe(7);
  });
  it("standard: the days off are the LOP; never more than the month", () => {
    expect(lopFromDaysOff({ rule: "STANDARD" }, { ...month, daysOff: 4 }).lop).toBe(4);
    expect(lopFromDaysOff({ rule: "NO_WORK_NO_PAY", payOffDays: false }, { ...month, daysOff: 29 }).lop).toBe(30);
  });
});

describe("fixed days off replace the weekly off", () => {
  it("is the default for PAID_OFFS only", () => {
    expect(ignoresWeeklyOff({ rule: "PAID_OFFS" })).toBe(true);
    expect(ignoresWeeklyOff({ rule: "PAID_OFFS", offsReplaceWeekly: false })).toBe(false);
    expect(ignoresWeeklyOff({ rule: "NO_WORK_NO_PAY" })).toBe(false);
  });
  it("a Sunday not worked is then a day off (LOP 1, which the allowance can cover)", () => {
    const sunday = "2026-11-01";
    const base = { date: sunday, shift: { ...DEFAULT_SHIFT, weeklyOffs: [0] }, holiday: null, leave: null, firstIn: null, lastOut: null, today: "2026-12-31", joined: null, trackingFrom: null } as any;
    expect(evaluateDay({ ...base, offOverride: null }).status).toBe("WEEKLY_OFF");
    expect(evaluateDay({ ...base, offOverride: false })).toMatchObject({ status: "ABSENT", lop: 1 });
  });
});
