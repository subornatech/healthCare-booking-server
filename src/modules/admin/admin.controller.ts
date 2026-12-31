import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import { PaymentService } from "../payment/payment.service.js";
import type { PaymentQueryInput } from "../payment/payment.schema.js";
import type { ListUsersQueryInput } from "../user/user.schema.js";
import type {
  AdminAppointmentsQueryInput,
  AdminCreateOperatorInput,
  AdminCreateOrganizationInput,
  AdminDoctorsQueryInput,
  AdminOperatorsQueryInput,
  AdminOrganizationsQueryInput,
  AdminUpdateOperatorInput,
  AdminUpdateOrganizationInput,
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

const getTransactionsSummary = asyncHandler(async (_req, res) => {
  sendSuccess(res, await PaymentService.getSummary());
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

/* ── Admin-managed operator accounts ────────────────────────────────── */

const listOperators = asyncHandler(async (req, res) => {
  const { items, meta } = await AdminService.listOperators(req.query as AdminOperatorsQueryInput);
  sendSuccess(res, items, { meta });
});

const createOperator = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await AdminService.createOperatorAccount(req.auth as AuthContext, req.body as AdminCreateOperatorInput),
    {
      status: 201,
      message: "Operator account created.",
    },
  );
});

const getOperator = asyncHandler(async (req, res) => {
  sendSuccess(res, await AdminService.getOperator(String(req.params.id)));
});

const updateOperator = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await AdminService.updateOperator(
      req.auth as AuthContext,
      String(req.params.id),
      req.body as AdminUpdateOperatorInput,
    ),
    { message: "Operator profile updated." },
  );
});

const setOperatorStatus = asyncHandler(async (req, res) => {
  const body = req.body as SetDoctorStatusInput;
  sendSuccess(
    res,
    await AdminService.setDoctorStatus(req.auth as AuthContext, String(req.params.id), body.isActive),
    { message: body.isActive ? "Operator reactivated." : "Operator deactivated." },
  );
});

const deleteOperator = asyncHandler(async (req, res) => {
  sendSuccess(res, await AdminService.deleteOperator(req.auth as AuthContext, String(req.params.id)), {
    message: "Operator account deleted.",
  });
});

/* ── Admin-managed Clinic & Hospital organizations ─────────────────── */

const listOrganizations = asyncHandler(async (req, res) => {
  const { items, meta } = await AdminService.listOrganizations(
    req.query as unknown as AdminOrganizationsQueryInput,
  );
  sendSuccess(res, items, { meta });
});

const createOrganization = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await AdminService.createOrganization(
      req.auth as AuthContext,
      req.body as AdminCreateOrganizationInput,
    ),
    {
      status: 201,
      message: "Organization created successfully.",
    },
  );
});

const getOrganization = asyncHandler(async (req, res) => {
  sendSuccess(res, await AdminService.getOrganization(String(req.params.id)));
});

const updateOrganization = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await AdminService.updateOrganization(
      req.auth as AuthContext,
      String(req.params.id),
      req.body as AdminUpdateOrganizationInput,
    ),
    { message: "Organization updated successfully." },
  );
});

const setOrganizationStatus = asyncHandler(async (req, res) => {
  const body = req.body as SetDoctorStatusInput;
  sendSuccess(
    res,
    await AdminService.setOrganizationStatus(
      req.auth as AuthContext,
      String(req.params.id),
      body.isActive,
    ),
    { message: body.isActive ? "Organization activated." : "Organization deactivated." },
  );
});

const listOrganizationBranches = asyncHandler(async (req, res) => {
  sendSuccess(res, await AdminService.listOrganizationBranches(String(req.params.id)));
});

export const AdminController = {
  listDoctors,
  pendingDoctors,
  reviewDoctor,
  setDoctorStatus,
  setUserRole,
  listUsers,
  listTransactions,
  getTransactionsSummary,
  getAnalytics,
  listAuditLogs,
  listAppointments,
  listOperators,
  createOperator,
  getOperator,
  updateOperator,
  setOperatorStatus,
  deleteOperator,
  listOrganizations,
  createOrganization,
  getOrganization,
  updateOrganization,
  setOrganizationStatus,
  listOrganizationBranches,
};
