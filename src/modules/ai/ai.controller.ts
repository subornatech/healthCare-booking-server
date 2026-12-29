import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { AiChatInput } from "./ai.schema.js";
import { AiService } from "./ai.service.js";

const chat = asyncHandler(async (req, res) => {
  const result = await AiService.chat(req.body as AiChatInput);
  sendSuccess(res, result);
});

export const AiController = { chat };
