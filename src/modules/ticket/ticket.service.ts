import type { Types } from "mongoose";

import { AppError } from "../../errors/app-error";
import { buildMeta, parsePagination } from "../../shared/pagination";
import { SupportTicket } from "./ticket.model";
import type { CreateTicketInput, TicketQueryInput, UpdateTicketInput } from "./ticket.schema";

const create = async (payload: CreateTicketInput) => SupportTicket.create({ ...payload, status: "Open" });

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
