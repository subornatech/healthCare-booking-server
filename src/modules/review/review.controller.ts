import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { FeaturedReviewQueryInput, ReviewQueryInput } from "./review.schema.js";
import { ReviewService } from "./review.service.js";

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

const featured = asyncHandler(async (req, res) => {
  const query = req.query as FeaturedReviewQueryInput;
  sendSuccess(res, await ReviewService.featured(query.limit ?? 6));
});

export const ReviewController = { create, list, mine, featured };
