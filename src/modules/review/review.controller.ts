import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type {
  AdminReviewQueryInput,
  FeaturedReviewQueryInput,
  ModerateReviewInput,
  MyReviewQueryInput,
  OperatorReviewQueryInput,
  ReportReviewInput,
  ReviewQueryInput,
  UpdateReviewInput,
} from "./review.schema.js";
import { ReviewService } from "./review.service.js";

const create = asyncHandler(async (req, res) => {
  sendSuccess(res, await ReviewService.create(req.auth as AuthContext, req.body), { status: 201 });
});

const list = asyncHandler(async (req, res) => {
  const { items, meta } = await ReviewService.list(req.query as ReviewQueryInput);
  sendSuccess(res, items, { meta });
});

const listByOperator = asyncHandler(async (req, res) => {
  const { items, summary, meta } = await ReviewService.listByOperator(
    String(req.params.operatorId),
    req.query as OperatorReviewQueryInput,
  );
  sendSuccess(res, { items, summary }, { meta });
});

const listForOwnOperator = asyncHandler(async (req, res) => {
  const { items, summary, meta } = await ReviewService.listForOwnOperator(
    req.auth as AuthContext,
    req.query as OperatorReviewQueryInput,
  );
  sendSuccess(res, { items, summary }, { meta });
});

const mine = asyncHandler(async (req, res) => {
  const { items, meta } = await ReviewService.mine(
    req.auth as AuthContext,
    req.query as MyReviewQueryInput,
  );
  sendSuccess(res, items, { meta });
});

const update = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await ReviewService.update(
      req.auth as AuthContext,
      String(req.params.id),
      req.body as UpdateReviewInput,
    ),
    { message: "Review updated." },
  );
});

const remove = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await ReviewService.remove(req.auth as AuthContext, String(req.params.id)),
    { message: "Review deleted." },
  );
});

const report = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await ReviewService.report(
      req.auth as AuthContext,
      String(req.params.id),
      req.body as ReportReviewInput,
    ),
    { message: "Review reported for moderation." },
  );
});

const featured = asyncHandler(async (req, res) => {
  const query = req.query as FeaturedReviewQueryInput;
  sendSuccess(res, await ReviewService.featured(query.limit ?? 6));
});

const adminList = asyncHandler(async (req, res) => {
  const { items, counts, meta } = await ReviewService.adminList(
    req.query as AdminReviewQueryInput,
  );
  sendSuccess(res, { items, counts }, { meta });
});

const adminModerate = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await ReviewService.adminModerate(
      req.auth as AuthContext,
      String(req.params.id),
      req.body as ModerateReviewInput,
    ),
    { message: "Review moderation updated." },
  );
});

const adminDelete = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await ReviewService.adminDelete(req.auth as AuthContext, String(req.params.id)),
    { message: "Review deleted by admin." },
  );
});

export const ReviewController = {
  create,
  list,
  listByOperator,
  listForOwnOperator,
  mine,
  update,
  remove,
  report,
  featured,
  adminList,
  adminModerate,
  adminDelete,
};
