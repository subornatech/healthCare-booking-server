import { Router } from "express";

import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { PrescriptionController } from "./prescription.controller.js";
import { issuePrescriptionSchema } from "./prescription.schema.js";

const router = Router();

router.use(requireAuth);
router.post("/:appointmentId", validate(issuePrescriptionSchema), PrescriptionController.issue);
router.get("/:appointmentId", PrescriptionController.getForAppointment);

export const PrescriptionRoutes = router;
