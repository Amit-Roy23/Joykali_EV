import { describe, expect, it } from "vitest";
import { coverFor, coverUntil, normaliseWarranty } from "../../services/warrantyService";
import { istDay } from "../accounting";

const at = (d: string) => new Date(`${d}T12:00:00+05:30`);

describe("warranty dates", () => {
  it("12 months from 1 Jan covers to 31 Dec", () => {
    expect(istDay(coverUntil(at("2026-01-01"), 12))).toBe("2026-12-31");
  });
  it("months land on the day before, across years", () => {
    expect(istDay(coverUntil(at("2026-12-12"), 12))).toBe("2027-12-11");
    expect(istDay(coverUntil(at("2026-12-12"), 36))).toBe("2029-12-11");
    expect(istDay(coverUntil(at("2026-11-15"), 2))).toBe("2027-01-14");
  });
  it("month end: 31 Jan + 1 month runs to the last day of February", () => {
    expect(istDay(coverUntil(at("2026-01-31"), 1))).toBe("2026-02-28");
    expect(istDay(coverUntil(at("2028-01-31"), 1))).toBe("2028-02-29"); // leap year
    expect(istDay(coverUntil(at("2028-02-29"), 12))).toBe("2029-02-28");
    expect(istDay(coverUntil(at("2026-03-01"), 1))).toBe("2026-03-31");
  });
  it("an IST late-night sale counts on its IST day", () => {
    expect(istDay(coverUntil(new Date("2026-03-31T20:00:00Z"), 12))).toBe("2027-03-31"); // 1 Apr 01:30 IST
  });
  it("cover lasts to the end of the last day", () => {
    const until = coverUntil(at("2026-01-01"), 12);
    expect(until.getTime()).toBeGreaterThan(new Date("2026-12-31T23:00:00+05:30").getTime());
    expect(until.getTime()).toBeLessThan(new Date("2027-01-01T00:00:00+05:30").getTime());
  });
});

describe("warranty settings and cover", () => {
  it("defaults missing values and refuses bad ones", () => {
    expect(normaliseWarranty({ batteryMonths: "24" })).toEqual({ vehicleMonths: 12, motorMonths: 24, batteryMonths: 24, chargerMonths: 12, controllerMonths: 12, kmLimit: 0 });
    expect(() => normaliseWarranty({ vehicleMonths: 121 })).toThrow();
    expect(() => normaliseWarranty({ kmLimit: -1 })).toThrow();
    expect(() => normaliseWarranty({ motorMonths: 1.5 })).toThrow();
  });
  const w = { status: "ACTIVE", kmLimit: 20000, parts: [{ part: "BATTERY", months: 36, until: coverUntil(at("2026-01-01"), 36) }] };
  it("covered inside the date and km", () => {
    expect(coverFor(w, "BATTERY", at("2028-12-31"), 19999).covered).toBe(true);
  });
  it("not covered after the date, over the km, for a part without cover, or when void", () => {
    expect(coverFor(w, "BATTERY", at("2029-01-01"), 10).covered).toBe(false);
    expect(coverFor(w, "BATTERY", at("2027-01-01"), 20001).covered).toBe(false);
    expect(coverFor(w, "MOTOR", at("2027-01-01"), 10).covered).toBe(false);
    expect(coverFor({ ...w, status: "VOID" }, "BATTERY", at("2027-01-01"), 10).covered).toBe(false);
  });
});
