import { Router } from "express";

import { StatisticsController } from "./statistics.controller.js";

const router = Router();

router.get("/public", StatisticsController.getPublic);

export const StatisticsRoutes = router;
