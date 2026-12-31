import mongoose, { Schema } from "mongoose";

import type { IPayment } from "./payment.interface.js";

const paymentSchema = new Schema<IPayment>(
  {
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    patient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    transactionId: { type: String, required: true, unique: true },
    bookingReference: { type: String, required: true, unique: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT" },
    status: {
      type: String,
      enum: ["Initiated", "Paid", "Failed", "Cancelled", "Refunded"],
      default: "Initiated",
    },
    validationStatus: {
      type: String,
      enum: ["Pending", "Valid", "Invalid"],
      default: "Pending",
    },
    gateway: { type: String, default: "sslcommerz" },
    gatewayTransactionId: { type: String, default: "" },
    paymentMethod: { type: String, default: "" },
    gatewayResponse: { type: Schema.Types.Mixed, default: {} },
    paidAt: { type: Date, default: null },
    failureReason: { type: String, default: "" },
  },
  { timestamps: true },
);

paymentSchema.index({ patient: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ validationStatus: 1, createdAt: -1 });
paymentSchema.index({ gateway: 1, createdAt: -1 });
paymentSchema.index({ gatewayTransactionId: 1 }, { sparse: true });

export const Payment = mongoose.models.Payment || mongoose.model<IPayment>("Payment", paymentSchema);
