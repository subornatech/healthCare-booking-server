import { userIdOf } from "../../middlewares/auth";
import { asyncHandler } from "../../shared/async-handler";
import { sendSuccess } from "../../shared/api-response";
import type { TicketQueryInput } from "./ticket.schema";
import { TicketService } from "./ticket.service";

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
