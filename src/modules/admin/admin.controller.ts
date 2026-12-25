import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { PaymentQueryInput } from "../payment/payment.schema.js";
import type { ListUsersQueryInput } from "../user/user.schema.js";
import type {
  AdminAppointmentsQueryInput,
  AdminDoctorsQueryInput,
  AuditLogQueryInput,
  PendingDoctorsQueryInput,
  SetDoctorStatusInput,
  VerifyDoctorInput,
} from "./admin.schema.js";
import { AdminService } from "./admin.service.js";

const listDoctors = asyncHandler(async (req, res) => {
  const { items, meta } = await AdminService.listDoctors(req.query as AdminDoctorsQueryInput);
  sendSuccess(res, items, { meta });
});

const pendingDoctors = asyncHandler(async (req, res) => {
  const { items, meta } = await AdminService.pendingDoctors(req.query as PendingDoctorsQueryInput);
  sendSuccess(res, items, { meta });
});

const reviewDoctor = asyncHandler(async (req, res) => {
  const body = req.body as VerifyDoctorInput;
  sendSuccess(
    res,
    await AdminService.reviewDoctor(req.auth as AuthContext, String(req.params.id), body),
    { message: "Verification status updated." },
  );
});

const setDoctorStatus = asyncHandler(async (req, res) => {
  const body = req.body as SetDoctorStatusInput;
  sendSuccess(
    res,
    await AdminService.setDoctorStatus(req.auth as AuthContext, String(req.params.id), body.isActive),
    { message: body.isActive ? "Operator reactivated." : "Operator suspended." },
  );
});

const setUserRole = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await AdminService.setUserRole(req.auth as AuthContext, String(req.params.id), req.body.role),
    { message: "Role updated." },
  );
});

const listUsers = asyncHandler(async (req, res) => {
  const { items, meta } = await AdminService.listUsers(req.query as ListUsersQueryInput);
  sendSuccess(res, items, { meta });
});

const listTransactions = asyncHandler(async (req, res) => {
  const { items, meta } = await AdminService.listTransactions(req.query as PaymentQueryInput);
  sendSuccess(res, items, { meta });
});

const getAnalytics = asyncHandler(async (_req, res) => {
  sendSuccess(res, await AdminService.getAnalytics());
});

const listAuditLogs = asyncHandler(async (req, res) => {
  const { items, meta } = await AdminService.listAuditLogs(req.query as AuditLogQueryInput);
  sendSuccess(res, items, { meta });
});

const listAppointments = asyncHandler(async (req, res) => {
  const { items, meta } = await AdminService.listAppointments(req.query as AdminAppointmentsQueryInput);
  sendSuccess(res, items, { meta });
});

export const AdminController = {
  listDoctors,
  pendingDoctors,
  reviewDoctor,
  setDoctorStatus,
  setUserRole,
  listUsers,
  listTransactions,
  getAnalytics,
  listAuditLogs,
  listAppointments,
};
