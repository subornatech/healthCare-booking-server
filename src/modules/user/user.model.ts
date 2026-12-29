import mongoose, { Schema } from "mongoose";

import type { IUser, Role } from "./user.interface.js";

const ROLES: Role[] = ["USER", "OPERATOR", "ADMIN"];

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, default: false },
    image: { type: String, default: "" },
    role: { type: String, enum: ROLES, default: "USER", index: true },
    bio: { type: String, default: "" },
    phone: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
  },
  { timestamps: true, collection: "user" },
);

userSchema.index({ role: 1, createdAt: -1 });

export const User = mongoose.models.User || mongoose.model<IUser>("User", userSchema);
