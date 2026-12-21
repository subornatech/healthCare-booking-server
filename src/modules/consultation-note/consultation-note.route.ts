import { Router } from "express";

import { requireAuth } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { ConsultationNoteController } from "./consultation-note.controller";
import { createNoteSchema } from "./consultation-note.schema";

const router = Router();

router.use(requireAuth);
router.post("/:appointmentId", validate(createNoteSchema), ConsultationNoteController.create);
router.get("/:appointmentId", ConsultationNoteController.getForAppointment);

export const ConsultationNoteRoutes = router;
