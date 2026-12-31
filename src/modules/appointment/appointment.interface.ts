import type { Types } from "mongoose";

export type AppointmentStatus =
  | "Pending"
  | "Confirmed"
  | "InProgress"
  | "Completed"
  | "Cancelled"
  | "Rejected"
  | "NoShow";
export type PaymentStatus = "Unpaid" | "Paid" | "Failed" | "Cancelled" | "Refunded";
export type ConsultationMode = "In-Person" | "Online";

export interface IAppointment {
  patient: Types.ObjectId;
  operator: Types.ObjectId;
  slot: Types.ObjectId;
  /** Optional branch location where the appointment takes place. */
  branch?: Types.ObjectId;
  date: Date;
  startTime: string;
  endTime: string;
  consultationFee: number;
  mode: ConsultationMode;
  status: AppointmentStatus;
  /** Never set from a client payload — only the verified gateway callback. */
  paymentStatus: PaymentStatus;
  /** Set only after server-side payment verification. */
  transactionId?: string;
  paidAt?: Date | null;
  symptoms: string;
  patientNotes?: string;
  patientAge?: number;
  patientGender?: "Male" | "Female" | "Other";
  attended: boolean;
  videoRoomId: string;
  meetingLink?: string;
  cancelledBy?: Types.ObjectId | null;
  cancelledAt?: Date;
  cancelReason?: string;
  confirmedAt?: Date | null;
  completedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}
