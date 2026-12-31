import mongoose, { Schema } from "mongoose";

import { REVIEW_STATUSES, type IReview, type IReviewCategories } from "./review.interface.js";

const reviewCategoriesSchema = new Schema<IReviewCategories>(
  {
    communication: { type: Number, min: 1, max: 5 },
    professionalism: { type: Number, min: 1, max: 5 },
    waitingTime: { type: Number, min: 1, max: 5 },
    consultationExperience: { type: Number, min: 1, max: 5 },
  },
  { _id: false },
);

const reviewSchema = new Schema<IReview>(
  {
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    patient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    operator: { type: Schema.Types.ObjectId, ref: "Operator", required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, trim: true, maxlength: 120, default: "" },
    comment: { type: String, trim: true, maxlength: 1000, default: "" },
    categories: { type: reviewCategoriesSchema, default: undefined },
    status: { type: String, enum: REVIEW_STATUSES, default: "visible", required: true },
    reportReason: { type: String, trim: true, maxlength: 500, default: undefined },
    reportedBy: { type: Schema.Types.ObjectId, ref: "User", default: undefined },
    reportedAt: { type: Date, default: undefined },
    moderatedBy: { type: Schema.Types.ObjectId, ref: "User", default: undefined },
    moderatedAt: { type: Date, default: undefined },
    moderationNote: { type: String, trim: true, maxlength: 500, default: undefined },
  },
  { timestamps: true },
);

// Prevent duplicate reviews for the same appointment by the same patient.
reviewSchema.index({ appointment: 1, patient: 1 }, { unique: true });
reviewSchema.index({ operator: 1, status: 1, createdAt: -1 });
reviewSchema.index({ operator: 1, status: 1, rating: -1 });
reviewSchema.index({ patient: 1, createdAt: -1 });
reviewSchema.index({ status: 1, createdAt: -1 });

export const Review = mongoose.models.Review || mongoose.model<IReview>("Review", reviewSchema);
