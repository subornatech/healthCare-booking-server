import type { Types } from "mongoose";

export type PaymentStatus = "Initiated" | "Paid" | "Failed" | "Cancelled" | "Refunded";
export type PaymentValidationStatus = "Pending" | "Valid" | "Invalid";

export interface IPayment {
  appointment: Types.ObjectId;
  patient: Types.ObjectId;
  transactionId: string;
  bookingReference: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  validationStatus: PaymentValidationStatus;
  gateway: string;
  gatewayTransactionId?: string;
  paymentMethod?: string;
  gatewayResponse?: Record<string, unknown>;
  paidAt?: Date;
  failureReason?: string;
  createdAt?: Date;
  updatedAt?: Date;
}
