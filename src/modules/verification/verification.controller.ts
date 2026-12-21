import { userIdOf } from "../../middlewares/auth";
import { asyncHandler } from "../../shared/async-handler";
import { sendSuccess } from "../../shared/api-response";
import type { VerificationQueryInput } from "./verification.schema";
import { VerificationService } from "./verification.service";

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
