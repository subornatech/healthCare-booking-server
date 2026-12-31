import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { PrescriptionController } from "./prescription.controller.js";
import {
  createPrescriptionSchema,
  issuePrescriptionSchema,
  prescriptionAppointmentParamSchema,
  prescriptionIdParamSchema,
  prescriptionListQuerySchema,
  updatePrescriptionSchema,
} from "./prescription.schema.js";

const router = Router();

router.use(requireAuth);

// Static routes MUST be declared before parameterized routes.
router.get(
  "/my-prescriptions",
  requireRole("USER"),
  validate(prescriptionListQuerySchema, "query"),
  PrescriptionController.listMine,
);
router.get(
  "/mine",
  requireRole("USER"),
  validate(prescriptionListQuerySchema, "query"),
  PrescriptionController.listMine,
);
router.get(
  "/operator/mine",
  requireRole("OPERATOR"),
  validate(prescriptionListQuerySchema, "query"),
  PrescriptionController.listForOperator,
);
router.get(
  "/detail/:id",
  validate(prescriptionIdParamSchema, "params"),
  PrescriptionController.getById,
);

router.post(
  "/",
  requireRole("OPERATOR"),
  validate(createPrescriptionSchema),
  PrescriptionController.create,
);
router.post(
  "/:appointmentId",
  requireRole("OPERATOR"),
  validate(prescriptionAppointmentParamSchema, "params"),
  validate(issuePrescriptionSchema),
  PrescriptionController.issue,
);
router.patch(
  "/:id",
  requireRole("OPERATOR"),
  validate(prescriptionIdParamSchema, "params"),
  validate(updatePrescriptionSchema),
  PrescriptionController.update,
);
router.get(
  "/:appointmentId",
  validate(prescriptionAppointmentParamSchema, "params"),
  PrescriptionController.getForAppointment,
);

export const PrescriptionRoutes = router;
