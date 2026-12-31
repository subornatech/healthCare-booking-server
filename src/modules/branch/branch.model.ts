import mongoose, { Schema } from "mongoose";

import type { BranchStatus, IBranch } from "./branch.interface.js";

const branchSchema = new Schema<IBranch>(
  {
    parentOperator: {
      type: Schema.Types.ObjectId,
      ref: "Operator",
      required: [true, "Parent clinic or hospital is required"],
      index: true,
    },
    name: {
      type: String,
      required: [true, "Branch name is required"],
      trim: true,
      maxlength: 150,
    },
    code: {
      type: String,
      required: [true, "Branch code is required"],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    address: {
      type: String,
      required: [true, "Branch address is required"],
      trim: true,
      maxlength: 300,
    },
    city: {
      type: String,
      required: [true, "City is required"],
      trim: true,
      maxlength: 100,
    },
    country: {
      type: String,
      required: [true, "Country is required"],
      trim: true,
      default: "Bangladesh",
      maxlength: 100,
    },
    phone: {
      type: String,
      required: [true, "Phone number is required"],
      trim: true,
      maxlength: 30,
    },
    email: {
      type: String,
      required: [true, "Email address is required"],
      trim: true,
      lowercase: true,
      maxlength: 150,
    },
    openTime: {
      type: String,
      required: [true, "Opening time is required"],
      trim: true,
    },
    closeTime: {
      type: String,
      required: [true, "Closing time is required"],
      trim: true,
    },
    departments: {
      type: [{ type: Schema.Types.ObjectId, ref: "Department" }],
      default: [],
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: ["Active", "Inactive"] satisfies BranchStatus[],
      default: "Active",
      index: true,
    },
  },
  { timestamps: true },
);

// Prevent duplicate branch codes inside the same parent clinic/hospital.
branchSchema.index({ parentOperator: 1, code: 1 }, { unique: true });
branchSchema.index({ status: 1, city: 1 });
branchSchema.index({ parentOperator: 1, status: 1 });
branchSchema.index({ departments: 1 });
branchSchema.index({ name: "text", code: "text", city: "text", address: "text" });

export const Branch = mongoose.models.Branch || mongoose.model<IBranch>("Branch", branchSchema);
