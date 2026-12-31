import mongoose, { Schema } from "mongoose";

import type { ISlot } from "./slot.interface.js";

const slotSchema = new Schema<ISlot>(
  {
    operator: { type: Schema.Types.ObjectId, ref: "Operator", required: true },
    branch: { type: Schema.Types.ObjectId, ref: "Branch", default: null, index: true },
    date: { type: Date, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    consultationFee: { type: Number, required: true, min: 0 },
    mode: { type: String, enum: ["In-Person", "Online"], required: true },
    status: { type: String, enum: ["Available", "Booked", "Blocked"], default: "Available" },
  },
  { timestamps: true },
);

// Uniqueness is the final backstop for the atomic claim in appointment.service.ts.
slotSchema.index({ operator: 1, date: 1, startTime: 1 }, { unique: true });
slotSchema.index({ date: 1, status: 1 });
slotSchema.index({ operator: 1, date: 1 });

export const Slot = mongoose.models.Slot || mongoose.model<ISlot>("Slot", slotSchema);
