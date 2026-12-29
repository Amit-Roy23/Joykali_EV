import { describe, expect, it } from "vitest";
import { keepPartsWhole } from "@/services/invoicePdf";

describe("keepPartsWhole", () => {
  it("joins words inside each part with non-breaking spaces and keeps the client's text", () => {
    const out = keepPartsWhole("DAG NO-909, MOUZA-254,  VILL- GOBINDAPUR, DIST- PASCHIM MEDINIPUR, KOLKATA");
    expect(out.replace(/\u00A0/g, " ")).toBe("DAG NO-909, MOUZA-254, VILL- GOBINDAPUR, DIST- PASCHIM MEDINIPUR, KOLKATA");
    expect(out).toContain("DIST-\u00A0PASCHIM\u00A0MEDINIPUR");
    expect(out.split(", ").length).toBe(5);
  });
  it("leaves a very long part breakable", () => {
    const long = "A VERY LONG LOCALITY NAME THAT GOES ON AND ON AND ON FOR A WHILE";
    expect(keepPartsWhole(long)).toBe(long);
  });
  it("handles empty input", () => {
    expect(keepPartsWhole("")).toBe("");
  });
});
