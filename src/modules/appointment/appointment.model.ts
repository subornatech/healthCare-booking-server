import mongoose, { Schema } from "mongoose";

import type { IAppointment } from "./appointment.interface.js";

const appointmentSchema = new Schema<IAppointment>(
  {
    patient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    operator: { type: Schema.Types.ObjectId, ref: "Operator", required: true },
    slot: { type: Schema.Types.ObjectId, ref: "Slot", required: true, unique: true },
    branch: { type: Schema.Types.ObjectId, ref: "Branch", default: null, index: true },
    date: { type: Date, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    consultationFee: { type: Number, required: true, min: 0 },
    mode: { type: String, enum: ["In-Person", "Online"], required: true },
    status: {
      type: String,
      enum: ["Pending", "Confirmed", "InProgress", "Completed", "Cancelled", "Rejected", "NoShow"],
      default: "Pending",
    },
    paymentStatus: {
      type: String,
      enum: ["Unpaid", "Paid", "Failed", "Cancelled", "Refunded"],
      default: "Unpaid",
    },
    transactionId: { type: String, default: "" },
    paidAt: { type: Date, default: null },
    symptoms: { type: String, default: "" },
    patientNotes: { type: String, default: "" },
    patientAge: { type: Number, min: 0, max: 130, default: undefined },
    patientGender: {
      type: String,
      enum: ["Male", "Female", "Other"],
      default: undefined,
    },
    attended: { type: Boolean, default: false },
    videoRoomId: { type: String, default: "" },
    meetingLink: { type: String, default: "" },
    cancelledBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, default: "" },
    confirmedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

appointmentSchema.index({ operator: 1, date: 1, startTime: 1, status: 1 });
appointmentSchema.index({ operator: 1, date: 1 });
appointmentSchema.index({ operator: 1, patient: 1, date: -1 });
appointmentSchema.index({ patient: 1, status: 1, date: -1 });
appointmentSchema.index({ status: 1, date: 1 });
appointmentSchema.index({ branch: 1, date: 1, status: 1 });

export const Appointment =
  mongoose.models.Appointment || mongoose.model<IAppointment>("Appointment", appointmentSchema);
