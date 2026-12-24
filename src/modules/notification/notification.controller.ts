import { userIdOf } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { NotificationQueryInput } from "./notification.schema.js";
import { NotificationService } from "./notification.service.js";

const listMine = asyncHandler(async (req, res) => {
  const { items, meta } = await NotificationService.listMine(userIdOf(req), req.query as NotificationQueryInput);
  sendSuccess(res, items, { meta });
});

const unreadCount = asyncHandler(async (req, res) => {
  sendSuccess(res, await NotificationService.unreadCount(userIdOf(req)));
});

const markRead = asyncHandler(async (req, res) => {
  sendSuccess(res, await NotificationService.markRead(userIdOf(req), String(req.params.id)));
});

const markAllRead = asyncHandler(async (req, res) => {
  sendSuccess(res, await NotificationService.markAllRead(userIdOf(req)));
});

export const NotificationController = { listMine, unreadCount, markRead, markAllRead };
