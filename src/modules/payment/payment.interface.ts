import type { Types } from "mongoose";

export type PaymentStatus = "Initiated" | "Paid" | "Failed" | "Cancelled" | "Refunded";

export interface IPayment {
  appointment: Types.ObjectId;
  patient: Types.ObjectId;
  transactionId: string;
  bookingReference: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  gateway: string;
  gatewayResponse?: Record<string, unknown>;
  paidAt?: Date;
  failureReason?: string;
  createdAt?: Date;
  updatedAt?: Date;
}
