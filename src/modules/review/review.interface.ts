import type { Types } from "mongoose";

export interface IReview {
  appointment: Types.ObjectId;
  patient: Types.ObjectId;
  operator: Types.ObjectId;
  rating: number;
  comment: string;
  createdAt?: Date;
  updatedAt?: Date;
}
