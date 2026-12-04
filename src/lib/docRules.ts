/**
 * Shared rules for uploaded papers (employee, company, dealer / distributor):
 * file type and size checks (the bytes must really be a PDF / JPG / PNG / WebP) and
 * number formats with their check digits (Aadhaar Verhoeff, GSTIN mod-36).
 */

export const MAX_DOC_BYTES = 4 * 1024 * 1024;
export type UploadFile = { name: string; type: string; data: Buffer };

const SNIFF: Array<[string, (b: Buffer) => boolean]> = [
  ["application/pdf", (b) => b.subarray(0, 5).toString("latin1") === "%PDF-"],
  ["image/png", (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ["image/jpeg", (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/webp", (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"],
];

/** The real type of the bytes, or null when it is not one we accept. */
export function sniffType(b: Buffer): string | null {
  for (const [t, ok] of SNIFF) if (ok(b)) return t;
  return null;
}

/** Returns an error message, or null when the file is fine. Sets the content type from the bytes. */
export function fileProblem(f: UploadFile | null | undefined): string | null {
  if (!f) return null;
  if (!f.data?.length) return "The file is empty";
  if (f.data.length > MAX_DOC_BYTES) return `File is larger than ${MAX_DOC_BYTES / 1024 / 1024} MB — scan at a lower resolution or upload a photo`;
  const real = sniffType(f.data);
  if (!real) return "Upload a PDF, JPG, PNG or WebP file";
  f.type = real;
  return null;
}

/* ---------------- Aadhaar (Verhoeff check digit) ---------------- */
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
export function verhoeffValid(num: string) {
  let c = 0;
  const digits = num.split("").reverse().map(Number);
  for (let i = 0; i < digits.length; i++) c = D[c][P[i % 8][digits[i]]];
  return c === 0;
}
export function aadhaarValid(n: string) {
  return /^[2-9]\d{11}$/.test(n) && verhoeffValid(n);
}

/* ---------------- GSTIN (mod-36 check character) ---------------- */
const B36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function gstinCheckChar(first14: string) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = B36.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(v / 36) + (v % 36);
  }
  return B36[(36 - (sum % 36)) % 36];
}
export function gstinValid(n: string) {
  return /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(n) && gstinCheckChar(n.slice(0, 14)) === n[14];
}

export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;
export const UDYAM_RE = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/**
 * Cleans and checks a document number. Returns { number } or { error }.
 * Unknown types pass through trimmed (licence numbers vary by state / municipality).
 */
export function checkDocNumber(type: string, raw?: string | null): { number: string; error?: string } {
  const v = String(raw || "").trim();
  if (!v) return { number: "" };
  switch (type) {
    case "AADHAAR": {
      const n = v.replace(/[\s-]/g, "");
      if (!/^\d{12}$/.test(n)) return { number: n, error: "Aadhaar number must be 12 digits" };
      if (!aadhaarValid(n)) return { number: n, error: "This Aadhaar number is not valid — check the digits" };
      return { number: n };
    }
    case "PAN": {
      const n = v.toUpperCase().replace(/\s/g, "");
      return PAN_RE.test(n) ? { number: n } : { number: n, error: "PAN must look like ABCDE1234F" };
    }
    case "GST": {
      const n = v.toUpperCase().replace(/\s/g, "");
      if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(n)) return { number: n, error: "GSTIN must be 15 characters, e.g. 19ABCDE1234F1Z5" };
      if (!gstinValid(n)) return { number: n, error: "This GSTIN's check character is wrong — check the number" };
      return { number: n };
    }
    case "UDYAM": {
      const n = v.toUpperCase().replace(/\s/g, "");
      return UDYAM_RE.test(n) ? { number: n } : { number: n, error: "Udyam number must look like UDYAM-WB-10-0012345" };
    }
    default:
      return { number: v.slice(0, 60) };
  }
}

/** XXXX XXXX 1234 */
export const maskAadhaar = (n?: string | null) => (n && /^\d{12}$/.test(n) ? `XXXX XXXX ${n.slice(8)}` : n || "");
