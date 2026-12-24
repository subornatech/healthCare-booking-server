import type { Types } from "mongoose";

export type TicketStatus = "Open" | "Answered" | "Closed";

export interface ISupportTicket {
  name: string;
  email: string;
  subject: string;
  message: string;
  /** Human-readable ticket reference, e.g. CS-20261224-A1B2C3. */
  reference?: string;
  status: TicketStatus;
  handledBy?: Types.ObjectId;
  response?: string;
  createdAt?: Date;
  updatedAt?: Date;
}
