import mongoose, { Schema, Model } from "mongoose";

/**
 * System-wide state that must survive the first-run erase (the erase skips this collection).
 * One document, _id "setup": the cross-server lock for the first-run setup and its result.
 * Vercel runs many copies of the app, so an in-memory flag cannot stop two setups at once —
 * this document can.
 */
export const SYSTEM_STATE_COLLECTION = "systemstates";

export interface ISystemState {
  _id: string;
  status: "RUNNING" | "DONE" | "FAILED";
  runId?: string;
  startedAt?: Date;
  completedAt?: Date | null;
  sessionsValidAfter?: Date | null;
  byName?: string;
  error?: string;
}

const SystemStateSchema = new Schema<ISystemState>(
  {
    _id: { type: String },
    status: { type: String, enum: ["RUNNING", "DONE", "FAILED"], required: true },
    runId: String,
    startedAt: Date,
    completedAt: { type: Date, default: null },
    sessionsValidAfter: { type: Date, default: null },
    byName: String,
    error: String,
  },
  { collection: SYSTEM_STATE_COLLECTION, timestamps: true }
);

export const SystemState: Model<ISystemState> = (mongoose.models.SystemState as Model<ISystemState>) || mongoose.model<ISystemState>("SystemState", SystemStateSchema);
