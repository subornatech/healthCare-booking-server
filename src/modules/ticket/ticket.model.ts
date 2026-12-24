import mongoose, { Schema } from "mongoose";

import type { ISupportTicket } from "./ticket.interface.js";

const ticketSchema = new Schema<ISupportTicket>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    subject: { type: String, required: true, trim: true },
    message: { type: String, required: true },
    reference: { type: String, trim: true, unique: true, sparse: true },
    status: { type: String, enum: ["Open", "Answered", "Closed"], default: "Open" },
    handledBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    response: { type: String, default: "" },
  },
  { timestamps: true },
);

ticketSchema.index({ status: 1, createdAt: -1 });
ticketSchema.index({ email: 1, createdAt: -1 });

export const SupportTicket = mongoose.models.SupportTicket || mongoose.model<ISupportTicket>("SupportTicket", ticketSchema);
