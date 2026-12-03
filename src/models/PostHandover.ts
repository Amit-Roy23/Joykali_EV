import mongoose, { Schema, Document, Model } from "mongoose";

/**
 * One hand-over of a post's work from an outgoing person (resigned, leaving, moved) to the
 * person who takes over: what moved, who did it and when. Shown on the Posts page.
 */
export interface IPostHandover extends Document {
  post?: mongoose.Types.ObjectId | null;
  postName: string;
  from: mongoose.Types.ObjectId;
  fromName: string;
  fromCode?: string;
  to: mongoose.Types.ObjectId;
  toName: string;
  toCode?: string;
  moved: {
    territories: string[];
    reportees: number;
    dealers: number;
    distributors: number;
    outlets: number;
    warehouses: number;
    schemes: number;
    manager: boolean;
  };
  warnings: string[];
  note?: string;
  byName: string;
  at: Date;
}

const PostHandoverSchema = new Schema<IPostHandover>(
  {
    post: { type: Schema.Types.ObjectId, ref: "Post", default: null, index: true },
    postName: { type: String, required: true },
    from: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fromName: { type: String, required: true },
    fromCode: String,
    to: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    toName: { type: String, required: true },
    toCode: String,
    moved: { type: Schema.Types.Mixed, default: {} },
    warnings: { type: [String], default: [] },
    note: String,
    byName: { type: String, required: true },
    at: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const PostHandover: Model<IPostHandover> =
  mongoose.models.PostHandover || mongoose.model<IPostHandover>("PostHandover", PostHandoverSchema);
