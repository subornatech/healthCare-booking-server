import { Router } from "express";

import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { ConsultationNoteController } from "./consultation-note.controller.js";
import { createNoteSchema } from "./consultation-note.schema.js";

const router = Router();

router.use(requireAuth);
router.post("/:appointmentId", validate(createNoteSchema), ConsultationNoteController.create);
router.get("/:appointmentId", ConsultationNoteController.getForAppointment);

export const ConsultationNoteRoutes = router;
