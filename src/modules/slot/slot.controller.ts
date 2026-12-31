import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { SlotQueryInput } from "./slot.schema.js";
import { SlotService } from "./slot.service.js";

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

const createBulk = asyncHandler(async (req, res) => {
  const result = await SlotService.createBulk(req.auth as AuthContext, req.body);
  sendSuccess(res, result, {
    status: 201,
    message: `Created ${result.createdCount} slot${result.createdCount === 1 ? "" : "s"}${
      result.skippedCount > 0 ? ` (${result.skippedCount} overlapping skipped)` : ""
    }.`,
  });
});

const update = asyncHandler(async (req, res) => {
  sendSuccess(res, await SlotService.update(req.auth as AuthContext, String(req.params.id), req.body));
});

const remove = asyncHandler(async (req, res) => {
  sendSuccess(res, await SlotService.remove(req.auth as AuthContext, String(req.params.id)));
});

export const SlotController = { list, mine, getById, create, createBulk, update, remove };
