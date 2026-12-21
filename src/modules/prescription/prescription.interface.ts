import type { Types } from "mongoose";

export interface IMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  notes?: string;
}

export interface IPrescription {
  appointment: Types.ObjectId;
  operator: Types.ObjectId;
  patient: Types.ObjectId;
  medicines: IMedicine[];
  diagnosis: string;
  advice: string;
  followUpDate?: Date;
  documentUrl: string;
  createdAt?: Date;
  updatedAt?: Date;
}
