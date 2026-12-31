import type { Types } from "mongoose";

export type SlotMode = "In-Person" | "Online";
export type SlotStatus = "Available" | "Booked" | "Blocked";

export interface ISlot {
  /** Derived from the authenticated session — never from the request body. */
  operator: Types.ObjectId;
  /** Optional branch location reference where this slot is hosted. */
  branch?: Types.ObjectId;
  date: Date;
  startTime: string;
  endTime: string;
  consultationFee: number;
  mode: SlotMode;
  status: SlotStatus;
  createdAt?: Date;
  updatedAt?: Date;
}
