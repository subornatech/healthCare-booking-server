import type { Types } from "mongoose";

export type TicketStatus = "Open" | "Answered" | "Closed";

export interface ISupportTicket {
  name: string;
  email: string;
  subject: string;
  message: string;
  status: TicketStatus;
  handledBy?: Types.ObjectId;
  response?: string;
  createdAt?: Date;
  updatedAt?: Date;
}
