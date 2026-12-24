import mongoose, { Schema } from "mongoose";

import type { IReview } from "./review.interface.js";

const reviewSchema = new Schema<IReview>(
  {
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    patient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    operator: { type: Schema.Types.ObjectId, ref: "Operator", required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: "" },
  },
  { timestamps: true },
);

reviewSchema.index({ operator: 1, rating: -1 });
reviewSchema.index({ patient: 1, createdAt: -1 });

export const Review = mongoose.models.Review || mongoose.model<IReview>("Review", reviewSchema);
