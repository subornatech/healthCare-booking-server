import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import { ConsultationNoteService } from "./consultation-note.service.js";

const create = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await ConsultationNoteService.create(req.auth as AuthContext, String(req.params.appointmentId), req.body),
    { status: 201 },
  );
});

const getForAppointment = asyncHandler(async (req, res) => {
  sendSuccess(res, await ConsultationNoteService.getForAppointment(req.auth as AuthContext, String(req.params.appointmentId)));
});

export const ConsultationNoteController = { create, getForAppointment };
