import type { Types } from "mongoose";

export interface IConsultationNote {
  appointment: Types.ObjectId;
  operator: Types.ObjectId;
  patient: Types.ObjectId;
  title: string;
  content: string;
  /** URL of the generated, downloadable document. */
  documentUrl: string;
  createdAt?: Date;
  updatedAt?: Date;
}
