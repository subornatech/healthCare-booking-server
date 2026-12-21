import { Router } from "express";

import { requireAuth } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { NotificationController } from "./notification.controller";
import { notificationQuerySchema } from "./notification.schema";

const router = Router();

router.use(requireAuth);
router.get("/", validate(notificationQuerySchema, "query"), NotificationController.listMine);
router.get("/unread-count", NotificationController.unreadCount);
router.patch("/read-all", NotificationController.markAllRead);
router.patch("/:id/read", NotificationController.markRead);

export const NotificationRoutes = router;
