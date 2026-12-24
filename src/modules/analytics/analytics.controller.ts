import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { AnalyticsQueryInput } from "./analytics.schema.js";
import { AnalyticsService } from "./analytics.service.js";

const operator = asyncHandler(async (req, res) => {
  sendSuccess(res, await AnalyticsService.forOperator(req.auth as AuthContext, req.query as AnalyticsQueryInput));
});

const admin = asyncHandler(async (_req, res) => {
  sendSuccess(res, await AnalyticsService.forAdmin());
});

export const AnalyticsController = { operator, admin };
