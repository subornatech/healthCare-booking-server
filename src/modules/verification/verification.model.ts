import mongoose, { Schema } from "mongoose";

import type { IVerificationRequest } from "./verification.interface.js";

const verificationSchema = new Schema<IVerificationRequest>(
  {
    operator: { type: Schema.Types.ObjectId, ref: "Operator", required: true, index: true },
    submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    registrationNumber: { type: String, required: true, trim: true },
    documents: { type: [String], default: [] },
    status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewNote: { type: String, default: "" },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

verificationSchema.index({ operator: 1, status: 1 });
verificationSchema.index({ status: 1, createdAt: -1 });

export const VerificationRequest =
  mongoose.models.VerificationRequest ||
  mongoose.model<IVerificationRequest>("VerificationRequest", verificationSchema);
