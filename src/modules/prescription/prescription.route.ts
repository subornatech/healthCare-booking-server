import { Router } from "express";

import { requireAuth } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { PrescriptionController } from "./prescription.controller";
import { issuePrescriptionSchema } from "./prescription.schema";

const router = Router();

router.use(requireAuth);
router.post("/:appointmentId", validate(issuePrescriptionSchema), PrescriptionController.issue);
router.get("/:appointmentId", PrescriptionController.getForAppointment);

export const PrescriptionRoutes = router;
