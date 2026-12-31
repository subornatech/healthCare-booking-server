
import type { Types } from "mongoose";

export type OperatorType = "Doctor" | "Clinic";
export type OrganizationType = "Clinic" | "Hospital";
export type VerificationStatus = "Pending" | "Approved" | "Rejected";

export interface IOperator {
  // Common fields
  /** ObjectId reference to the Better Auth `user` document. */
  userId: Types.ObjectId;
  operatorType: OperatorType;
  name: string;
  email: string;
  phone: string;
  profileImage?: string;
  bio?: string;
  address?: string;
  city: string;
  country: string;
  department?: Types.ObjectId;
  /** Optional branch location reference for doctors/clinics. */
  branch?: Types.ObjectId;

  // Doctor fields
  specialization?: string;
  qualification?: string;
  experience?: number;
  consultationFee?: number;

  // Clinic fields
  clinicName?: string;
  /** Distinguishes Clinic vs Hospital organizations while keeping operatorType backward-compatible. */
  organizationType?: OrganizationType;
  services?: string[];
  /** Consultation modes offered — drives the `mode` search filter. */
  modes?: string[];
  openHours?: string;
  closeHours?: string;

  // Verification — restored from the previously commented-out block.
  registrationNumber?: string;
  verificationDocument?: string;
  verificationStatus?: VerificationStatus;
  rejectionReason?: string;
  isVerified?: boolean;
  isActive?: boolean;
  ratingAverage?: number;
  ratingCount?: number;

  // Timestamps
  createdAt?: Date;
  updatedAt?: Date;
}
