import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import { AppError } from "../../errors/app-error.js";
import type { BranchQueryInput } from "./branch.validation.js";
import { BranchService } from "./branch.service.js";

const list = asyncHandler(async (req, res) => {
  if (!req.auth) throw AppError.unauthorized();
  const result = await BranchService.list(req.auth, req.query as unknown as BranchQueryInput);
  sendSuccess(res, result.items, { meta: result.meta });
});

const listPublic = asyncHandler(async (req, res) => {
  const result = await BranchService.listPublic(req.query as unknown as BranchQueryInput);
  sendSuccess(res, result.items, { meta: result.meta });
});

const getStats = asyncHandler(async (req, res) => {
  if (!req.auth) throw AppError.unauthorized();
  sendSuccess(res, await BranchService.getStats(req.auth));
});

const getById = asyncHandler(async (req, res) => {
  if (!req.auth) throw AppError.unauthorized();
  sendSuccess(res, await BranchService.getById(req.auth, String(req.params.id)));
});

const create = asyncHandler(async (req, res) => {
  sendSuccess(res, await BranchService.create(req.body), {
    status: 201,
    message: "Branch created successfully.",
  });
});

const update = asyncHandler(async (req, res) => {
  sendSuccess(res, await BranchService.update(String(req.params.id), req.body), {
    message: "Branch updated successfully.",
  });
});

const updateStatus = asyncHandler(async (req, res) => {
  sendSuccess(res, await BranchService.updateStatus(String(req.params.id), req.body.status), {
    message: `Branch ${req.body.status === "Active" ? "activated" : "deactivated"} successfully.`,
  });
});

const remove = asyncHandler(async (req, res) => {
  sendSuccess(res, await BranchService.remove(String(req.params.id)), {
    message: "Branch deleted successfully.",
  });
});

export const BranchController = {
  list,
  listPublic,
  getStats,
  getById,
  create,
  update,
  updateStatus,
  remove,
};
