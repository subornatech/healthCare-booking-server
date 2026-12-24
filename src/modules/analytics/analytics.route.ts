import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { AnalyticsController } from "./analytics.controller.js";
import { analyticsQuerySchema } from "./analytics.schema.js";

const router = Router();

router.get("/operator", requireAuth, requireRole("OPERATOR"), validate(analyticsQuerySchema, "query"), AnalyticsController.operator);
router.get("/admin", requireAuth, requireRole("ADMIN"), AnalyticsController.admin);

export const AnalyticsRoutes = router;
