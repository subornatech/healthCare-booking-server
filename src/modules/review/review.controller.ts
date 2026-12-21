import type { AuthContext } from "../../middlewares/auth";
import { asyncHandler } from "../../shared/async-handler";
import { sendSuccess } from "../../shared/api-response";
import type { ReviewQueryInput } from "./review.schema";
import { ReviewService } from "./review.service";

const create = asyncHandler(async (req, res) => {
  sendSuccess(res, await ReviewService.create(req.auth as AuthContext, req.body), { status: 201 });
});

const list = asyncHandler(async (req, res) => {
  const { items, meta } = await ReviewService.list(req.query as ReviewQueryInput);
  sendSuccess(res, items, { meta });
});

const mine = asyncHandler(async (req, res) => {
  sendSuccess(res, await ReviewService.mine(req.auth as AuthContext));
});

export const ReviewController = { create, list, mine };
