import type { Types } from "mongoose";

export type BranchStatus = "Active" | "Inactive";

export interface IBranch {
  /** Existing Clinic/Hospital Operator document this branch belongs to. */
  parentOperator: Types.ObjectId;
  name: string;
  /** Unique branch code scoped to the parent clinic/hospital (stored uppercase). */
  code: string;
  address: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  /** Opening time in 24-hour HH:mm format. */
  openTime: string;
  /** Closing time in 24-hour HH:mm format. */
  closeTime: string;
  /** Medical departments available at this branch. */
  departments: Types.ObjectId[];
  description: string;
  status: BranchStatus;
  createdAt?: Date;
  updatedAt?: Date;
}
