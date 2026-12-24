import { userIdOf } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { TicketQueryInput } from "./ticket.schema.js";
import { TicketService } from "./ticket.service.js";

const create = asyncHandler(async (req, res) => {
  sendSuccess(res, await TicketService.create(req.body), { status: 201 });
});

const list = asyncHandler(async (req, res) => {
  const { items, meta } = await TicketService.list(req.query as TicketQueryInput);
  sendSuccess(res, items, { meta });
});

const getById = asyncHandler(async (req, res) => {
  sendSuccess(res, await TicketService.getById(String(req.params.id)));
});

const update = asyncHandler(async (req, res) => {
  sendSuccess(res, await TicketService.update(String(req.params.id), userIdOf(req), req.body));
});

export const TicketController = { create, list, getById, update };
