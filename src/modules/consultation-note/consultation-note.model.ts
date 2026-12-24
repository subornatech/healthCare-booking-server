import mongoose, { Schema } from "mongoose";

import type { IConsultationNote } from "./consultation-note.interface.js";

const consultationNoteSchema = new Schema<IConsultationNote>(
  {
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    operator: { type: Schema.Types.ObjectId, ref: "Operator", required: true },
    patient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true },
    content: { type: String, default: "" },
    documentUrl: { type: String, default: "" },
  },
  { timestamps: true },
);

consultationNoteSchema.index({ patient: 1, createdAt: -1 });
consultationNoteSchema.index({ operator: 1, createdAt: -1 });

export const ConsultationNote =
  mongoose.models.ConsultationNote || mongoose.model<IConsultationNote>("ConsultationNote", consultationNoteSchema);
