import { describe, expect, it } from "vitest";
import { aadhaarValid, checkDocNumber, fileProblem, gstinCheckChar, gstinValid, maskAadhaar, sniffType } from "../docRules";

describe("document numbers", () => {
  it("Aadhaar: 12 digits, not 0/1 first, Verhoeff check digit", () => {
    expect(aadhaarValid("499118665246")).toBe(true);
    expect(aadhaarValid("499118665247")).toBe(false);
    expect(aadhaarValid("099118665246")).toBe(false);
    expect(checkDocNumber("AADHAAR", "4991 1866 5246")).toEqual({ number: "499118665246" });
    expect(checkDocNumber("AADHAAR", "12345").error).toMatch(/12 digits/);
    expect(maskAadhaar("499118665246")).toBe("XXXX XXXX 5246");
  });
  it("GSTIN: format and mod-36 check character", () => {
    expect(gstinValid("27AAPFU0939F1ZV")).toBe(true);
    expect(gstinValid("29AAGCB7383J1Z4")).toBe(true);
    expect(gstinValid("27AAPFU0939F1ZW")).toBe(false);
    const body = "19ABCDE1234F1Z";
    expect(gstinValid(body + gstinCheckChar(body))).toBe(true);
    expect(checkDocNumber("GST", "19abcde1234f1z" + gstinCheckChar(body)).number).toBe(body + gstinCheckChar(body));
    expect(checkDocNumber("GST", "19ABCDE1234F1Z").error).toMatch(/15 characters/);
  });
  it("PAN and Udyam", () => {
    expect(checkDocNumber("PAN", "abcde1234f")).toEqual({ number: "ABCDE1234F" });
    expect(checkDocNumber("PAN", "ABCD1234F").error).toBeTruthy();
    expect(checkDocNumber("UDYAM", "udyam-wb-10-0012345")).toEqual({ number: "UDYAM-WB-10-0012345" });
    expect(checkDocNumber("UDYAM", "UDYAM-WB-10-12345").error).toBeTruthy();
    expect(checkDocNumber("TRADE_LICENCE", " TL/2026/123 ")).toEqual({ number: "TL/2026/123" });
  });
});

describe("uploaded files", () => {
  it("type comes from the bytes, not the name", () => {
    expect(sniffType(Buffer.from("%PDF-1.7 ..."))).toBe("application/pdf");
    expect(sniffType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("image/jpeg");
    expect(sniffType(Buffer.from("MZ\x90\x00 executable"))).toBeNull();
    const fake = { name: "aadhaar.pdf", type: "application/pdf", data: Buffer.from("<html>not a pdf</html>") };
    expect(fileProblem(fake)).toMatch(/PDF, JPG/);
    const jpgAsPdf = { name: "x.pdf", type: "application/pdf", data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]) };
    expect(fileProblem(jpgAsPdf)).toBeNull();
    expect(jpgAsPdf.type).toBe("image/jpeg");
    expect(fileProblem({ name: "big.pdf", type: "application/pdf", data: Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(5 * 1024 * 1024)]) })).toMatch(/larger/);
  });
});
