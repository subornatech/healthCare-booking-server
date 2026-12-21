import type { Types } from "mongoose";

export interface ISavedSpecialist {
  patient: Types.ObjectId;
  operator: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}
