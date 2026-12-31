import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { AppointmentController } from "./appointment.controller.js";
import {
  adminAppointmentListQuerySchema,
  appointmentQuerySchema,
  attendanceSchema,
  cancelAppointmentSchema,
  createAppointmentSchema,
  operatorPatientsQuerySchema,
  queueQuerySchema,
  rescheduleAppointmentSchema,
  updateStatusSchema,
} from "./appointment.schema.js";

const router = Router();

router.use(requireAuth);

router.get(
  "/",
  requireRole("ADMIN"),
  validate(adminAppointmentListQuerySchema, "query"),
  AppointmentController.listAllAdmin,
);
router.post("/", requireRole("USER"), validate(createAppointmentSchema), AppointmentController.create);
// `/my` and `/my-appointments` are aliases kept for the dashboard/booking contract; `/mine` remains canonical.
router.get("/my/summary", requireRole("USER"), AppointmentController.mySummary);
router.get("/my", requireRole("USER"), validate(appointmentQuerySchema, "query"), AppointmentController.mine);
router.get("/my-appointments", requireRole("USER"), validate(appointmentQuerySchema, "query"), AppointmentController.mine);
router.get("/mine", requireRole("USER"), validate(appointmentQuerySchema, "query"), AppointmentController.mine);
router.get("/operator/queue", requireRole("OPERATOR"), validate(queueQuerySchema, "query"), AppointmentController.queue);
router.get(
  "/operator/patients",
  requireRole("OPERATOR"),
  validate(operatorPatientsQuerySchema, "query"),
  AppointmentController.patients,
);
router.patch("/:id/cancel", requireRole("USER"), validate(cancelAppointmentSchema), AppointmentController.cancel);
router.patch("/:id/reschedule", requireRole("USER"), validate(rescheduleAppointmentSchema), AppointmentController.reschedule);
router.get("/:id/receipt", AppointmentController.receipt);
router.patch("/:id/attendance", requireRole("OPERATOR"), validate(attendanceSchema), AppointmentController.attendance);
router.patch("/:id/status", requireRole("OPERATOR"), validate(updateStatusSchema), AppointmentController.status);
router.get("/:id", AppointmentController.getById);

export const AppointmentRoutes = router;
