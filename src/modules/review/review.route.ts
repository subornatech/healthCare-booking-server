import { Router } from "express";

import { requireAuth } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { ReviewController } from "./review.controller";
import { createReviewSchema, reviewQuerySchema } from "./review.schema";

const router = Router();

router.get("/", validate(reviewQuerySchema, "query"), ReviewController.list);
router.use(requireAuth);
router.post("/", validate(createReviewSchema), ReviewController.create);
router.get("/mine", ReviewController.mine);

export const ReviewRoutes = router;
