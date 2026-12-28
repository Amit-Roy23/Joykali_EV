import { describe, expect, it } from "vitest";
import { addDaysYmd, effectiveQuoteStatus, quoteLine, quoteTotals } from "../quotation";

describe("quotation maths", () => {
  it("prices a line: qty × rate − discount, GST on the rest", () => {
    const l = quoteLine({ qty: 2, rate: 10000000, discount: 500000, gstRate: 5 });
    expect(l.taxable).toBe(19500000);
    expect(l.tax).toBe(975000);
  });

  it("non-GST lines carry no tax whatever rate is sent", () => {
    expect(quoteLine({ qty: 1, rate: 10000, gstRate: 18, nonGst: true }).tax).toBe(0);
  });

  it("splits CGST / SGST in our state and IGST elsewhere, other charges after GST", () => {
    const lines = [{ qty: 1, rate: 7000000, gstRate: 5 }, { qty: 3, rate: 33333, gstRate: 18 }];
    const extras = [{ label: "Registration", amount: 120000 }, { label: "Blank", amount: 0 }];
    const intra = quoteTotals(lines, extras, "19", "19");
    expect(intra.interState).toBe(false);
    expect(intra.cgst + intra.sgst).toBe(intra.tax);
    expect(intra.extras).toHaveLength(1);
    expect(intra.total).toBe(intra.taxable + intra.tax + 120000);
    const inter = quoteTotals(lines, extras, "19", "20");
    expect(inter.interState).toBe(true);
    expect(inter.igst).toBe(inter.tax);
  });

  it("refuses bad input", () => {
    expect(() => quoteLine({ qty: 0, rate: 100, gstRate: 5 })).toThrow(/Quantity/);
    expect(() => quoteLine({ qty: 1, rate: 100, discount: 200, gstRate: 5 })).toThrow(/Discount/);
    expect(() => quoteLine({ qty: 1, rate: 100, gstRate: 7 })).toThrow(/GST rate/);
    expect(() => quoteTotals([], [], "19", "19")).toThrow(/at least one/);
    expect(() => quoteTotals([{ qty: 1, rate: 1, gstRate: 5 }], [{ label: " ", amount: 5 }], "19", "19")).toThrow(/Name each/);
  });

  it("DRAFT / SENT past the valid date read as expired", () => {
    expect(effectiveQuoteStatus({ status: "SENT", validUntil: "2026-12-01" }, "2026-12-02")).toBe("EXPIRED");
    expect(effectiveQuoteStatus({ status: "SENT", validUntil: "2026-12-02" }, "2026-12-02")).toBe("SENT");
    expect(effectiveQuoteStatus({ status: "ACCEPTED", validUntil: "2026-12-01" }, "2026-12-09")).toBe("ACCEPTED");
    expect(addDaysYmd("2026-12-25", 15)).toBe("2027-01-09");
  });
});
