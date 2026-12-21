import type { AuthContext } from "../../middlewares/auth";
import { asyncHandler } from "../../shared/async-handler";
import { sendSuccess } from "../../shared/api-response";
import { PrescriptionService } from "./prescription.service";

const issue = asyncHandler(async (req, res) => {
  sendSuccess(res, await PrescriptionService.issue(req.auth as AuthContext, String(req.params.appointmentId), req.body), {
    status: 201,
  });
});

const getForAppointment = asyncHandler(async (req, res) => {
  sendSuccess(res, await PrescriptionService.getForAppointment(req.auth as AuthContext, String(req.params.appointmentId)));
});

export const PrescriptionController = { issue, getForAppointment };
