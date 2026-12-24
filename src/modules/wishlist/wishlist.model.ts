import mongoose, { Schema } from "mongoose";

import type { ISavedSpecialist } from "./wishlist.interface.js";

const wishlistSchema = new Schema<ISavedSpecialist>(
  {
    patient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    operator: { type: Schema.Types.ObjectId, ref: "Operator", required: true },
  },
  { timestamps: true },
);

wishlistSchema.index({ patient: 1, operator: 1 }, { unique: true });
wishlistSchema.index({ patient: 1, createdAt: -1 });

export const SavedSpecialist =
  mongoose.models.SavedSpecialist || mongoose.model<ISavedSpecialist>("SavedSpecialist", wishlistSchema);
