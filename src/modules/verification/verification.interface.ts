import type { Types } from "mongoose";

export type VerificationDecision = "Pending" | "Approved" | "Rejected";

export interface IVerificationRequest {
  operator: Types.ObjectId;
  submittedBy: Types.ObjectId;
  registrationNumber: string;
  documents: string[];
  status: VerificationDecision;
  reviewedBy?: Types.ObjectId;
  reviewNote?: string;
  reviewedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}
