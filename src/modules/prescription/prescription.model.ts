import mongoose, { Schema } from "mongoose";

import type { IPrescription } from "./prescription.interface.js";

const medicineSchema = new Schema(
  {
    name: { type: String, required: true },
    dosage: { type: String, required: true },
    frequency: { type: String, required: true },
    duration: { type: String, required: true },
    notes: { type: String, default: "" },
  },
  { _id: false },
);

const prescriptionSchema = new Schema<IPrescription>(
  {
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    operator: { type: Schema.Types.ObjectId, ref: "Operator", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    medicines: { type: [medicineSchema], default: [] },
    diagnosis: { type: String, default: "" },
    advice: { type: String, default: "" },
    followUpDate: { type: Date, default: null },
    documentUrl: { type: String, default: "" },
  },
  { timestamps: true },
);

prescriptionSchema.index({ patient: 1, createdAt: -1 });
prescriptionSchema.index({ operator: 1, createdAt: -1 });

export const Prescription =
  mongoose.models.Prescription || mongoose.model<IPrescription>("Prescription", prescriptionSchema);
