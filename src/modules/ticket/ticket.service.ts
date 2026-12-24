import { randomBytes } from "node:crypto";
import type { Types } from "mongoose";

import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { SupportTicket } from "./ticket.model.js";
import type { CreateTicketInput, TicketQueryInput, UpdateTicketInput } from "./ticket.schema.js";

/** Generate a short, readable reference for the contact form confirmation. */
function generateReference(): string {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `CS-${day}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

const create = async (payload: CreateTicketInput) =>
  SupportTicket.create({ ...payload, status: "Open", reference: generateReference() });

const list = async (query: TicketQueryInput) => {
  const pagination = parsePagination(query);
  const filter = query.status ? { status: query.status } : {};
  const [items, total] = await Promise.all([
    SupportTicket.find(filter).sort({ createdAt: -1, _id: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    SupportTicket.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const getById = async (id: string) => {
  const ticket = await SupportTicket.findById(id).lean();
  if (!ticket) throw AppError.notFound("Support ticket not found.", "TICKET_NOT_FOUND");
  return ticket;
};

/** The handling admin is injected from the session. */
const update = async (id: string, adminId: Types.ObjectId, payload: UpdateTicketInput) => {
  const ticket = await SupportTicket.findById(id);
  if (!ticket) throw AppError.notFound("Support ticket not found.", "TICKET_NOT_FOUND");
  if (payload.status !== undefined) ticket.status = payload.status;
  if (payload.response !== undefined) {
    ticket.response = payload.response;
    if (!payload.status) ticket.status = "Answered";
  }
  ticket.handledBy = adminId;
  await ticket.save();
  return ticket;
};

export const TicketService = { create, list, getById, update };
