import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type {
  AppointmentQueryInput,
  OperatorPatientsQueryInput,
  QueueQueryInput,
} from "./appointment.schema.js";
import { AppointmentService } from "./appointment.service.js";

const create = asyncHandler(async (req, res) => {
  sendSuccess(res, await AppointmentService.create(req.auth as AuthContext, req.body), { status: 201 });
});

const mine = asyncHandler(async (req, res) => {
  const { items, meta } = await AppointmentService.listMine(req.auth as AuthContext, req.query as AppointmentQueryInput);
  sendSuccess(res, items, { meta });
});

const queue = asyncHandler(async (req, res) => {
  sendSuccess(res, await AppointmentService.operatorQueue(req.auth as AuthContext, req.query as QueueQueryInput));
});

const patients = asyncHandler(async (req, res) => {
  const { items, meta } = await AppointmentService.listOperatorPatients(
    req.auth as AuthContext,
    req.query as OperatorPatientsQueryInput,
  );
  sendSuccess(res, items, { meta });
});

const getById = asyncHandler(async (req, res) => {
  sendSuccess(res, await AppointmentService.getById(req.auth as AuthContext, String(req.params.id)));
});

const cancel = asyncHandler(async (req, res) => {
  sendSuccess(res, await AppointmentService.cancel(req.auth as AuthContext, String(req.params.id), req.body?.reason));
});

const attendance = asyncHandler(async (req, res) => {
  sendSuccess(res, await AppointmentService.markAttendance(req.auth as AuthContext, String(req.params.id), req.body.attended));
});

const status = asyncHandler(async (req, res) => {
  sendSuccess(res, await AppointmentService.updateStatus(req.auth as AuthContext, String(req.params.id), req.body.status));
});

export const AppointmentController = { create, mine, queue, patients, getById, cancel, attendance, status };
