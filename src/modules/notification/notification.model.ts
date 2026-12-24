import mongoose, { Schema } from "mongoose";

import type { INotification } from "./notification.interface.js";

const notificationSchema = new Schema<INotification>(
  {
    recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: {
      type: String,
      enum: [
        "APPOINTMENT_CREATED", "APPOINTMENT_CONFIRMED", "APPOINTMENT_CANCELLED",
        "QUEUE_UPDATED", "PAYMENT_RECEIVED", "VERIFICATION_APPROVED",
        "VERIFICATION_REJECTED", "PRESCRIPTION_ISSUED", "NOTE_ADDED", "SYSTEM",
      ],
      required: true,
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    data: { type: Schema.Types.Mixed, default: {} },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true },
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

export const Notification =
  mongoose.models.Notification || mongoose.model<INotification>("Notification", notificationSchema);
