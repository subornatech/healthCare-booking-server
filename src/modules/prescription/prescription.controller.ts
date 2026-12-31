import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type {
  CreatePrescriptionInput,
  IssuePrescriptionInput,
  PrescriptionListQueryInput,
  UpdatePrescriptionInput,
} from "./prescription.schema.js";
import { PrescriptionService } from "./prescription.service.js";

const create = asyncHandler(async (req, res) => {
  const { appointmentId, ...payload } = req.body as CreatePrescriptionInput;
  sendSuccess(
    res,
    await PrescriptionService.issue(req.auth as AuthContext, appointmentId, payload),
    { status: 201, message: "Prescription issued successfully." },
  );
});

const issue = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await PrescriptionService.issue(
      req.auth as AuthContext,
      String(req.params.appointmentId),
      req.body as IssuePrescriptionInput,
    ),
    { status: 201, message: "Prescription issued successfully." },
  );
});

const getByIdOrAppointment = asyncHandler(async (req, res) => {
  const id = String(req.params.id ?? req.params.appointmentId);
  sendSuccess(
    res,
    await PrescriptionService.getByIdOrAppointment(req.auth as AuthContext, id),
  );
});

const listMine = asyncHandler(async (req, res) => {
  const { items, meta } = await PrescriptionService.listMine(
    req.auth as AuthContext,
    req.query as PrescriptionListQueryInput,
  );
  sendSuccess(res, items, { meta });
});

const listForOperator = asyncHandler(async (req, res) => {
  const { items, meta } = await PrescriptionService.listForOperator(
    req.auth as AuthContext,
    req.query as PrescriptionListQueryInput,
  );
  sendSuccess(res, items, { meta });
});

const adminList = asyncHandler(async (req, res) => {
  const { items, summary, meta } = await PrescriptionService.adminList(
    req.query as PrescriptionListQueryInput,
  );
  sendSuccess(res, { items, summary }, { meta });
});

const update = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await PrescriptionService.update(
      req.auth as AuthContext,
      String(req.params.id),
      req.body as UpdatePrescriptionInput,
    ),
    { message: "Prescription updated successfully." },
  );
});

export const PrescriptionController = {
  create,
  issue,
  update,
  getForAppointment: getByIdOrAppointment,
  getById: getByIdOrAppointment,
  listMine,
  listForOperator,
  adminList,
};
