import type { Types } from "mongoose";

export type AppointmentStatus = "Pending" | "Confirmed" | "InProgress" | "Completed" | "Cancelled";
export type PaymentStatus = "Unpaid" | "Paid" | "Failed" | "Cancelled" | "Refunded";
export type ConsultationMode = "In-Person" | "Online";

export interface IAppointment {
  patient: Types.ObjectId;
  operator: Types.ObjectId;
  slot: Types.ObjectId;
  date: Date;
  startTime: string;
  endTime: string;
  consultationFee: number;
  mode: ConsultationMode;
  status: AppointmentStatus;
  /** Never set from a client payload — only the verified gateway callback. */
  paymentStatus: PaymentStatus;
  symptoms: string;
  attended: boolean;
  videoRoomId: string;
  cancelledAt?: Date;
  cancelReason?: string;
  createdAt?: Date;
  updatedAt?: Date;
}
