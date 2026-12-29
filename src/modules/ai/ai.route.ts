import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import { validate } from "../../middlewares/validate.js";
import { AiController } from "./ai.controller.js";
import { aiChatSchema } from "./ai.schema.js";

const router = Router();

/** Dedicated tighter rate limit for Gemini-backed chat requests. */
const aiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Too many AI assistant requests. Please wait a few minutes and try again.",
    },
  },
});

router.post("/chat", aiRateLimiter, validate(aiChatSchema), AiController.chat);

export const AiRoutes = router;
