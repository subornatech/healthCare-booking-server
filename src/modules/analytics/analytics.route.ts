import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { AnalyticsController } from "./analytics.controller";
import { analyticsQuerySchema } from "./analytics.schema";

const router = Router();

router.get("/operator", requireAuth, requireRole("OPERATOR"), validate(analyticsQuerySchema, "query"), AnalyticsController.operator);
router.get("/admin", requireAuth, requireRole("ADMIN"), AnalyticsController.admin);

export const AnalyticsRoutes = router;
