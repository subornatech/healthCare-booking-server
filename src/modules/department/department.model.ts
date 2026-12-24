import mongoose, { Schema } from "mongoose";

import type { IDepartment } from "./department.interface.js";

const departmentSchema = new Schema<IDepartment>(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, default: "" },
    icon: { type: String, default: "stethoscope" },
    isActive: { type: Boolean, default: true, index: true },
    displayOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

departmentSchema.index({ isActive: 1, displayOrder: 1 });

export const Department =
  mongoose.models.Department || mongoose.model<IDepartment>("Department", departmentSchema);
