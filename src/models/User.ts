import mongoose, { Schema, Document, Model } from "mongoose";
import { UserRole } from "@/types";

export interface IUser extends Document {
  employeeCode: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  reportsTo?: mongoose.Types.ObjectId | IUser | null;
  dealer?: mongoose.Types.ObjectId | null;
  /** For DISTRIBUTOR logins: the distributor company this user acts for. */
  distributor?: mongoose.Types.ObjectId | null;
  /** For OUTLET logins (and FECs posted at a showroom): the company outlet. */
  outlet?: mongoose.Types.ObjectId | null;
  /** The post (designation) this person holds; its access level is `role`. */
  post?: mongoose.Types.ObjectId | null;
  /** Territories this person covers now: districts for an ASM, areas for an FSE (history in TerritoryAssignment). */
  territories?: mongoose.Types.ObjectId[];
  /** For STORE_MANAGER logins: the warehouse they run. */
  warehouse?: mongoose.Types.ObjectId | null;
  /** Warehouses this person may see stock of (set by Admin, e.g. for an ASM). Empty = all warehouses. */
  warehouseAccess?: mongoose.Types.ObjectId[];
  /** Statutory numbers for PF / ESI returns. */
  uan?: string;
  esiNumber?: string;
  department?: mongoose.Types.ObjectId | null;
  shift?: mongoose.Types.ObjectId | null;
  /** FIELD staff punch anywhere (location recorded); OFFICE staff must be inside the office radius. */
  attendanceMode?: "FIELD" | "OFFICE" | "HYBRID" | "NONE";
  /** Not on the monthly payroll: no payslip is made (e.g. paid outside payroll). */
  payrollExcluded?: boolean;
  payrollExcludedReason?: string;
  /** How absence becomes loss of pay for this person; DEFAULT = the company rule in HR setup. */
  payRule?: "DEFAULT" | "STANDARD" | "NO_WORK_NO_PAY" | "PAID_OFFS";
  /** PAID_OFFS: own number of days off a month (null = the company number). */
  paidOffsPerMonth?: number | null;
  profile?: {
    dob?: string;
    gender?: string;
    bloodGroup?: string;
    address?: string;
    emergencyName?: string;
    emergencyPhone?: string;
    emergencyRelation?: string;
    photo?: mongoose.Types.ObjectId | null;
  };
  noticeDays?: number;
  exitDate?: Date | null;
  designation: string;
  joiningDate: Date;
  status: "ACTIVE" | "INACTIVE";
  passwordHash: string;
  mustChangePassword: boolean;
  lastLoginAt?: Date;
  failedLoginAttempts: number;
  lockUntil?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    employeeCode: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    phone: { type: String, required: true, trim: true },
    role: {
      type: String,
      required: true,
      enum: ["FEC", "OUTLET", "ASM", "HR_MANAGER", "ACCOUNTANT", "STORE_MANAGER", "STAFF", "BUSINESS_HEAD", "MANAGING_PARTNER", "ADMIN", "SUPER_DISTRIBUTOR", "DISTRIBUTOR", "DEALER", "SUB_DEALER"],
      index: true,
    },
    reportsTo: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    dealer: { type: Schema.Types.ObjectId, ref: "Dealer", default: null },
    distributor: { type: Schema.Types.ObjectId, ref: "Distributor", default: null, index: true },
    outlet: { type: Schema.Types.ObjectId, ref: "Outlet", default: null, index: true },
    warehouse: { type: Schema.Types.ObjectId, ref: "Warehouse", default: null },
    warehouseAccess: { type: [{ type: Schema.Types.ObjectId, ref: "Warehouse" }], default: [] },
    territories: { type: [{ type: Schema.Types.ObjectId, ref: "Territory" }], default: [], index: true },
    post: { type: Schema.Types.ObjectId, ref: "Post", default: null, index: true },
    uan: { type: String, trim: true, default: "" },
    esiNumber: { type: String, trim: true, default: "" },
    department: { type: Schema.Types.ObjectId, ref: "Department", default: null, index: true },
    shift: { type: Schema.Types.ObjectId, ref: "Shift", default: null },
    attendanceMode: { type: String, enum: ["FIELD", "OFFICE", "HYBRID", "NONE"], default: "FIELD" },
    payrollExcluded: { type: Boolean, default: false },
    payrollExcludedReason: { type: String, trim: true, default: "" },
    payRule: { type: String, enum: ["DEFAULT", "STANDARD", "NO_WORK_NO_PAY", "PAID_OFFS"], default: "DEFAULT" },
    paidOffsPerMonth: { type: Number, default: null, min: 0, max: 15 },
    profile: {
      dob: String,
      gender: String,
      bloodGroup: String,
      address: String,
      emergencyName: String,
      emergencyPhone: String,
      emergencyRelation: String,
      photo: { type: Schema.Types.ObjectId, ref: "StoredFile", default: null },
    },
    noticeDays: { type: Number, default: 30 },
    exitDate: { type: Date, default: null },
    designation: { type: String, required: true, trim: true },
    joiningDate: { type: Date, required: true, default: Date.now },
    status: { type: String, enum: ["ACTIVE", "INACTIVE"], default: "ACTIVE", index: true },
    passwordHash: { type: String, required: true },
    mustChangePassword: { type: Boolean, default: false },
    lastLoginAt: { type: Date },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
  },
  { timestamps: true }
);

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", UserSchema);

