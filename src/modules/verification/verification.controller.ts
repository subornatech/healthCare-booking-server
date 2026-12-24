import { userIdOf } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { VerificationQueryInput } from "./verification.schema.js";
import { VerificationService } from "./verification.service.js";

const submit = asyncHandler(async (req, res) => {
  sendSuccess(res, await VerificationService.submit(userIdOf(req), req.body), { status: 201 });
});

const list = asyncHandler(async (req, res) => {
  const { items, meta } = await VerificationService.list(req.query as VerificationQueryInput);
  sendSuccess(res, items, { meta });
});

const getById = asyncHandler(async (req, res) => {
  sendSuccess(res, await VerificationService.getById(String(req.params.id)));
});

const review = asyncHandler(async (req, res) => {
  sendSuccess(res, await VerificationService.review(String(req.params.id), userIdOf(req), req.body));
});

export const VerificationController = { submit, list, getById, review };
