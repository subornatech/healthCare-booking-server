import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { ReviewController } from "./review.controller.js";
import {
  createReviewSchema,
  featuredReviewQuerySchema,
  myReviewQuerySchema,
  operatorIdParamSchema,
  operatorReviewQuerySchema,
  reportReviewSchema,
  reviewIdParamSchema,
  reviewQuerySchema,
  updateReviewSchema,
} from "./review.schema.js";

const router = Router();

// Public routes (static paths before parameterized paths)
router.get("/", validate(reviewQuerySchema, "query"), ReviewController.list);
router.get("/featured", validate(featuredReviewQuerySchema, "query"), ReviewController.featured);

// Authenticated operator-scoped route MUST come before public `/operator/:operatorId`
router.get(
  "/operator/mine",
  requireAuth,
  requireRole("OPERATOR"),
  validate(operatorReviewQuerySchema, "query"),
  ReviewController.listForOwnOperator,
);

// Public doctor/clinic reviews & rating summary
router.get(
  "/operator/:operatorId",
  validate(operatorIdParamSchema, "params"),
  validate(operatorReviewQuerySchema, "query"),
  ReviewController.listByOperator,
);

// Authenticated patient & moderation reporting routes
router.use(requireAuth);
router.get(
  "/my-reviews",
  requireRole("USER"),
  validate(myReviewQuerySchema, "query"),
  ReviewController.mine,
);
router.get(
  "/mine",
  requireRole("USER"),
  validate(myReviewQuerySchema, "query"),
  ReviewController.mine,
);
router.post("/", requireRole("USER"), validate(createReviewSchema), ReviewController.create);
router.patch(
  "/:id",
  requireRole("USER"),
  validate(reviewIdParamSchema, "params"),
  validate(updateReviewSchema),
  ReviewController.update,
);
router.delete(
  "/:id",
  requireRole("USER"),
  validate(reviewIdParamSchema, "params"),
  ReviewController.remove,
);
router.post(
  "/:id/report",
  validate(reviewIdParamSchema, "params"),
  validate(reportReviewSchema),
  ReviewController.report,
);

export const ReviewRoutes = router;
