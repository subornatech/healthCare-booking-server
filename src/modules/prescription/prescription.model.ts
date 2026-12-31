import mongoose, { Schema } from "mongoose";

import type { IPrescription } from "./prescription.interface.js";

const medicineSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    strength: { type: String, trim: true, maxlength: 80, default: "" },
    dosage: { type: String, required: true, trim: true, maxlength: 80 },
    frequency: { type: String, required: true, trim: true, maxlength: 80 },
    duration: { type: String, required: true, trim: true, maxlength: 80 },
    route: { type: String, trim: true, maxlength: 80, default: "" },
    instructions: { type: String, trim: true, maxlength: 300, default: "" },
    notes: { type: String, trim: true, maxlength: 300, default: "" },
  },
  { _id: false },
);

const revisionSchema = new Schema(
  {
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, trim: true, maxlength: 500, default: "" },
    summary: { type: String, trim: true, maxlength: 500, required: true },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const prescriptionSchema = new Schema<IPrescription>(
  {
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    operator: { type: Schema.Types.ObjectId, ref: "Operator", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    diagnosis: { type: String, trim: true, maxlength: 1000, default: "" },
    symptoms: { type: [String], default: [] },
    medicines: { type: [medicineSchema], default: [] },
    advice: { type: String, trim: true, maxlength: 2000, default: "" },
    doctorNotes: { type: String, trim: true, maxlength: 2000, default: "" },
    followUpDate: { type: Date, default: null },
    documentUrl: { type: String, trim: true, default: "" },
    revisionHistory: { type: [revisionSchema], default: [] },
  },
  { timestamps: true },
);

prescriptionSchema.index({ patient: 1, createdAt: -1 });
prescriptionSchema.index({ operator: 1, createdAt: -1 });
prescriptionSchema.index({ createdAt: -1 });

export const Prescription =
  mongoose.models.Prescription || mongoose.model<IPrescription>("Prescription", prescriptionSchema);
