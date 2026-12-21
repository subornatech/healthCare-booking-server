import type { AuthContext } from "../../middlewares/auth";
import { asyncHandler } from "../../shared/async-handler";
import { sendSuccess } from "../../shared/api-response";
import type { AnalyticsQueryInput } from "./analytics.schema";
import { AnalyticsService } from "./analytics.service";

const operator = asyncHandler(async (req, res) => {
  sendSuccess(res, await AnalyticsService.forOperator(req.auth as AuthContext, req.query as AnalyticsQueryInput));
});

const admin = asyncHandler(async (_req, res) => {
  sendSuccess(res, await AnalyticsService.forAdmin());
});

export const AnalyticsController = { operator, admin };
