import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { AppointmentController } from "./appointment.controller.js";
import {
  appointmentQuerySchema,
  attendanceSchema,
  cancelAppointmentSchema,
  createAppointmentSchema,
  queueQuerySchema,
  updateStatusSchema,
} from "./appointment.schema.js";

const router = Router();

router.use(requireAuth);

router.post("/", requireRole("USER"), validate(createAppointmentSchema), AppointmentController.create);
router.get("/mine", requireRole("USER"), validate(appointmentQuerySchema, "query"), AppointmentController.mine);
router.get("/operator/queue", requireRole("OPERATOR"), validate(queueQuerySchema, "query"), AppointmentController.queue);
router.patch("/:id/cancel", requireRole("USER"), validate(cancelAppointmentSchema), AppointmentController.cancel);
router.patch("/:id/attendance", requireRole("OPERATOR"), validate(attendanceSchema), AppointmentController.attendance);
router.patch("/:id/status", requireRole("OPERATOR"), validate(updateStatusSchema), AppointmentController.status);
router.get("/:id", AppointmentController.getById);

export const AppointmentRoutes = router;
