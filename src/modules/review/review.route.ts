import { Router } from "express";

import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { ReviewController } from "./review.controller.js";
import { createReviewSchema, featuredReviewQuerySchema, reviewQuerySchema } from "./review.schema.js";

const router = Router();

router.get("/", validate(reviewQuerySchema, "query"), ReviewController.list);
router.get("/featured", validate(featuredReviewQuerySchema, "query"), ReviewController.featured);
router.use(requireAuth);
router.post("/", validate(createReviewSchema), ReviewController.create);
router.get("/mine", ReviewController.mine);

export const ReviewRoutes = router;
