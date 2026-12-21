import type { Types } from "mongoose";

export type NotificationType =
  | "APPOINTMENT_CREATED"
  | "APPOINTMENT_CONFIRMED"
  | "APPOINTMENT_CANCELLED"
  | "QUEUE_UPDATED"
  | "PAYMENT_RECEIVED"
  | "VERIFICATION_APPROVED"
  | "VERIFICATION_REJECTED"
  | "PRESCRIPTION_ISSUED"
  | "NOTE_ADDED"
  | "SYSTEM";

export interface INotification {
  recipient: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}
