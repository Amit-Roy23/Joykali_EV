import mongoose, { Schema, Document, Model } from "mongoose";

export interface ISetting extends Document {
  companyName: string;
  brandTagline?: string;
  logoUrl?: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  stateCode: string; // e.g. "19" for West Bengal
  gstin: string;
  pan: string;
  phone: string;
  email: string;
  website?: string;
  invoiceTerms: string[];
  /** Bank account printed on invoices (blank = the default bank account in Accounts). */
  invoiceBank?: { bankName?: string; branch?: string; accountName?: string; accountNo?: string; ifsc?: string };
  codePrefixes: {
    employee: string;
    dealer: string;
    sale: string;
    purchase: string;
    payroll: string;
    payslip: string;
  };
  statutoryDeductions: {
    pfRate: number; // e.g. 12%
    esiRate: number; // e.g. 0.75%
    ptMonthlyPaise: number; // e.g. ₹200 = 20000 paise
    pfEnabled: boolean;
    esiEnabled: boolean;
    ptEnabled: boolean;
    ptMode?: "WB_SLAB" | "FLAT";
    /** Statutory PF wage ceiling (₹15,000) — PF is 12% of min(basic, ceiling) when capped. */
    pfWageCeilingPaise?: number;
    pfCapAtCeiling?: boolean;
    employerEsiRate?: number;
  };
  /** How a gross salary is split automatically into components. */
  salaryRules?: {
    basicPct: number; // % of gross
    hraPctOfBasic: number; // % of basic
    conveyancePaise: number; // fixed monthly
  };
  logistics?: {
    /** Consignments at or above this value need an e-way bill before dispatch. */
    ewayBillThresholdPaise: number;
    /** The person who loads a DO may not also dispatch it. */
    requireSeparateDispatcher: boolean;
    /** Warn this many days before a fleet document expires. */
    docExpiryWarningDays: number;
  };
  hr?: {
    /** Attendance counts towards pay from this IST date (YYYY-MM-DD); empty = attendance not yet in use. */
    trackingFrom?: string;
    /** Every Nth late mark in a month costs half a day (0 = off). */
    latesPerHalfDay: number;
    otMultiplier: number;
    otEligibleRoles: string[];
    /** Office punch radius for OFFICE-mode staff. */
    office?: { lat?: number; lng?: number; radiusM?: number };
    maxAdvancePctOfGross: number;
    maxLoanMultipleOfGross: number;
    idleLogoutMinutes: number;
    /** Company default for turning absence into loss of pay (see applyPayRule). */
    payRule?: "STANDARD" | "NO_WORK_NO_PAY" | "PAID_OFFS";
    /** PAID_OFFS: days off a month that are not cut. */
    paidOffsPerMonth?: number;
    /** NO_WORK_NO_PAY: weekly offs and holidays are still paid. */
    payOffDays?: boolean;
    /** Fixed days off replace the weekly off (true) or come on top of it (false). */
    paidOffsReplaceWeekly?: boolean;
  };
  accounts?: {
    /** Heads offered for company expenses (and budgets). */
    expenseCategories: string[];
    /** Expenses at or above this total need Business Head + Managing Partner approval before payment. */
    expenseApprovalPaise: number;
    /** Heads for receipts that are income in the P&L (anything else is capital / loans). */
    incomeHeads: string[];
  };
  updatedBy?: mongoose.Types.ObjectId;
  /** Set once by the first-run setup (/setup); the setup page is closed after that. */
  setupCompletedAt?: Date | null;
  setupByName?: string;
  /** Sessions (access tokens) issued before this moment are refused — set at setup so old demo logins end. */
  sessionsValidAfter?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const SettingSchema = new Schema<ISetting>(
  {
    companyName: { type: String, required: true, default: "Joykali EV Mobility" },
    brandTagline: { type: String, default: "Driving the Green Future" },
    logoUrl: { type: String, default: "" },
    address: { type: String, default: "" },
    city: { type: String, default: "Kolkata" },
    state: { type: String, required: true, default: "West Bengal" },
    pincode: { type: String, default: "" },
    stateCode: { type: String, required: true, default: "19" },
    gstin: { type: String, default: "" },
    pan: { type: String, default: "" },
    phone: { type: String, default: "" },
    email: { type: String, default: "" },
    website: { type: String, default: "https://www.joykaliev.online" },
    invoiceBank: {
      type: new Schema({ bankName: String, branch: String, accountName: String, accountNo: String, ifsc: String }, { _id: false }),
      default: () => ({}),
    },
    invoiceTerms: [
      {
        type: String,
        default: [
          "Goods once sold will not be taken back without authorization.",
          "Warranty as per OEM manufacturer terms & conditions.",
          "Disputes subject to Kolkata jurisdiction only.",
        ],
      },
    ],
    codePrefixes: {
      employee: { type: String, default: "JKE" },
      dealer: { type: String, default: "JKD" },
      sale: { type: String, default: "JKS" },
      purchase: { type: String, default: "JKP" },
      payroll: { type: String, default: "PR" },
      payslip: { type: String, default: "PS" },
    },
    statutoryDeductions: {
      pfRate: { type: Number, default: 12 },
      esiRate: { type: Number, default: 0.75 },
      ptMonthlyPaise: { type: Number, default: 20000 }, // ₹200
      pfEnabled: { type: Boolean, default: true },
      esiEnabled: { type: Boolean, default: true },
      ptEnabled: { type: Boolean, default: true },
      // WB_SLAB = West Bengal slab table on gross; FLAT = ptMonthlyPaise for everyone
      ptMode: { type: String, enum: ["WB_SLAB", "FLAT"], default: "WB_SLAB" },
      pfWageCeilingPaise: { type: Number, default: 1500000 },
      pfCapAtCeiling: { type: Boolean, default: true },
      employerEsiRate: { type: Number, default: 3.25 },
    },
    salaryRules: {
      basicPct: { type: Number, default: 50 },
      hraPctOfBasic: { type: Number, default: 40 },
      conveyancePaise: { type: Number, default: 160000 },
    },
    logistics: {
      ewayBillThresholdPaise: { type: Number, default: 5000000 },
      requireSeparateDispatcher: { type: Boolean, default: true },
      docExpiryWarningDays: { type: Number, default: 15 },
    },
    hr: {
      trackingFrom: { type: String, default: "" },
      latesPerHalfDay: { type: Number, default: 3 },
      otMultiplier: { type: Number, default: 2 },
      otEligibleRoles: { type: [String], default: ["FEC", "OUTLET"] },
      office: { lat: Number, lng: Number, radiusM: { type: Number, default: 200 } },
      maxAdvancePctOfGross: { type: Number, default: 50 },
      maxLoanMultipleOfGross: { type: Number, default: 3 },
      idleLogoutMinutes: { type: Number, default: 30 },
      payRule: { type: String, enum: ["STANDARD", "NO_WORK_NO_PAY", "PAID_OFFS"], default: "STANDARD" },
      paidOffsPerMonth: { type: Number, default: 2, min: 0, max: 15 },
      payOffDays: { type: Boolean, default: true },
      paidOffsReplaceWeekly: { type: Boolean, default: true },
    },
    accounts: {
      expenseCategories: {
        type: [String],
        default: [
          "Rent",
          "Electricity & water",
          "Fuel & conveyance",
          "Freight & transport",
          "Repairs & maintenance",
          "Office supplies & printing",
          "Telephone & internet",
          "Marketing & advertising",
          "Professional & legal fees",
          "Bank charges",
          "Insurance",
          "Travel",
          "Staff welfare",
          "Miscellaneous",
        ],
      },
      expenseApprovalPaise: { type: Number, default: 1000000 },
      incomeHeads: { type: [String], default: ["Interest income", "Scrap sale", "Commission received", "Other income"] },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
    setupCompletedAt: { type: Date, default: null },
    setupByName: { type: String },
    sessionsValidAfter: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Setting: Model<ISetting> =
  mongoose.models.Setting || mongoose.model<ISetting>("Setting", SettingSchema);

