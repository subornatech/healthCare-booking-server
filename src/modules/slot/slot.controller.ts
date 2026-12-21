import type { AuthContext } from "../../middlewares/auth";
import { asyncHandler } from "../../shared/async-handler";
import { sendSuccess } from "../../shared/api-response";
import type { SlotQueryInput } from "./slot.schema";
import { SlotService } from "./slot.service";

const list = asyncHandler(async (req, res) => {
  const { items, meta } = await SlotService.listPublic(req.query as SlotQueryInput);
  sendSuccess(res, items, { meta });
});

const mine = asyncHandler(async (req, res) => {
  sendSuccess(res, await SlotService.listMine(req.auth as AuthContext));
});

const getById = asyncHandler(async (req, res) => {
  sendSuccess(res, await SlotService.getById(String(req.params.id)));
});

const create = asyncHandler(async (req, res) => {
  sendSuccess(res, await SlotService.create(req.auth as AuthContext, req.body), { status: 201 });
});

const update = asyncHandler(async (req, res) => {
  sendSuccess(res, await SlotService.update(req.auth as AuthContext, String(req.params.id), req.body));
});

const remove = asyncHandler(async (req, res) => {
  sendSuccess(res, await SlotService.remove(req.auth as AuthContext, String(req.params.id)));
});

export const SlotController = { list, mine, getById, create, update, remove };
