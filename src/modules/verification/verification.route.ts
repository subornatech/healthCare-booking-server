import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { VerificationController } from "./verification.controller";
import {
  reviewVerificationSchema,
  submitVerificationSchema,
  verificationQuerySchema,
} from "./verification.schema";

const router = Router();

router.post("/submit", requireAuth, requireRole("OPERATOR"), validate(submitVerificationSchema), VerificationController.submit);

router.get("/", requireAuth, requireRole("ADMIN"), validate(verificationQuerySchema, "query"), VerificationController.list);
router.get("/:id", requireAuth, requireRole("ADMIN"), VerificationController.getById);
router.patch("/:id/review", requireAuth, requireRole("ADMIN"), validate(reviewVerificationSchema), VerificationController.review);

export const VerificationRoutes = router;
