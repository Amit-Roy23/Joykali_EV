import mongoose, { Schema, Document, Model } from "mongoose";
import { VehicleStatus } from "@/types";

export interface IVehicle {
  _id?: mongoose.Types.ObjectId;
  chassisNumber: string;
  motorNumber: string;
  batteryNumber: string;
  chargerNumber?: string;
  color: string;
  model: mongoose.Types.ObjectId;
  status: VehicleStatus;
  currentLocationType: "WAREHOUSE" | "DEALER" | "IN_TRANSIT" | "DISTRIBUTOR" | "OUTLET";
  currentLocationOutlet?: mongoose.Types.ObjectId | null;
  /** Company warehouse holding the vehicle while currentLocationType is WAREHOUSE (null = main warehouse). */
  warehouse?: mongoose.Types.ObjectId | null;
  /** Network sale / outlet transfer currently moving this vehicle. */
  transfer?: mongoose.Types.ObjectId | null;
  currentLocationDealer?: mongoose.Types.ObjectId | null;
  currentLocationDistributor?: mongoose.Types.ObjectId | null;
  /** The warehouse Delivery Order currently holding this vehicle (reserved / in transit). */
  deliveryOrder?: mongoose.Types.ObjectId | null;
  purchase?: mongoose.Types.ObjectId | null;
  sale?: mongoose.Types.ObjectId | null;
  /** Battery taken off (vehicle sold without battery) — the battery is in item stock. */
  batteryRemoved?: boolean;
  /** Entered as opening stock (no supplier invoice): cost per unit in paise, ex-GST, and the date. */
  openingCost?: number | null;
  openingDate?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const VehicleSchema = new Schema<IVehicle>(
  {
    // required for new vehicles; older ones entered without it carry a temporary "TBA-000123" tag
    chassisNumber: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
    // optional: may be filled in later
    motorNumber: { type: String, default: "", uppercase: true, trim: true },
    batteryNumber: { type: String, default: "", uppercase: true, trim: true },
    chargerNumber: { type: String, uppercase: true, trim: true },
    color: { type: String, default: "Not stated", trim: true },
    model: { type: Schema.Types.ObjectId, ref: "VehicleModel", required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ["IN_STOCK", "ALLOCATED_TO_DEALER", "SOLD", "RETURNED", "RESERVED", "IN_TRANSIT", "WITH_DISTRIBUTOR", "MISSING", "AT_OUTLET", "WITH_DEALER"],
      default: "IN_STOCK",
      index: true,
    },
    currentLocationType: {
      type: String,
      enum: ["WAREHOUSE", "DEALER", "IN_TRANSIT", "DISTRIBUTOR", "OUTLET"],
      default: "WAREHOUSE",
      index: true,
    },
    currentLocationDealer: { type: Schema.Types.ObjectId, ref: "Dealer", default: null, index: true },
    currentLocationDistributor: { type: Schema.Types.ObjectId, ref: "Distributor", default: null, index: true },
    currentLocationOutlet: { type: Schema.Types.ObjectId, ref: "Outlet", default: null, index: true },
    warehouse: { type: Schema.Types.ObjectId, ref: "Warehouse", default: null, index: true },
    transfer: { type: Schema.Types.ObjectId, default: null },
    deliveryOrder: { type: Schema.Types.ObjectId, ref: "DeliveryOrder", default: null, index: true },
    purchase: { type: Schema.Types.ObjectId, ref: "Purchase", default: null },
    sale: { type: Schema.Types.ObjectId, ref: "Sale", default: null },
    batteryRemoved: { type: Boolean, default: false },
    openingCost: { type: Number, default: null },
    openingDate: { type: String, default: null },
  },
  { timestamps: true }
);

export const Vehicle: Model<IVehicle> =
  mongoose.models.Vehicle || mongoose.model<IVehicle>("Vehicle", VehicleSchema);

