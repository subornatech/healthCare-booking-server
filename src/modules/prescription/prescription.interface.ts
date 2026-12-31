import type { Types } from "mongoose";

export interface IMedicine {
  name: string;
  strength?: string;
  dosage: string;
  frequency: string;
  duration: string;
  route?: string;
  instructions?: string;
  /** Legacy alias kept for backward compatibility with earlier records. */
  notes?: string;
}

export interface IPrescriptionRevision {
  updatedBy: Types.ObjectId;
  reason?: string;
  summary: string;
  updatedAt: Date;
}

export interface IPrescription {
  appointment: Types.ObjectId;
  operator: Types.ObjectId;
  patient: Types.ObjectId;
  diagnosis: string;
  symptoms: string[];
  medicines: IMedicine[];
  advice: string;
  doctorNotes: string;
  followUpDate?: Date | null;
  documentUrl: string;
  revisionHistory?: IPrescriptionRevision[];
  createdAt?: Date;
  updatedAt?: Date;
}
