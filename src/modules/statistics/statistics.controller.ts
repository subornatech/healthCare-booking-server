import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import { StatisticsService } from "./statistics.service.js";

const getPublic = asyncHandler(async (_req, res) => {
  sendSuccess(res, await StatisticsService.getPublic());
});

export const StatisticsController = { getPublic };
