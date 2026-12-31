import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { paymentQuerySchema } from "../payment/payment.schema.js";
import { PrescriptionController } from "../prescription/prescription.controller.js";
import { prescriptionListQuerySchema } from "../prescription/prescription.schema.js";
import { ReviewController } from "../review/review.controller.js";
import {
  adminReviewQuerySchema,
  moderateReviewSchema,
  reviewIdParamSchema,
} from "../review/review.schema.js";
import { listUsersQuerySchema } from "../user/user.schema.js";
import { AdminController } from "./admin.controller.js";
import {
  adminAppointmentsQuerySchema,
  adminCreateOperatorSchema,
  adminCreateOrganizationSchema,
  adminDoctorsQuerySchema,
  adminOperatorsQuerySchema,
  adminOrganizationsQuerySchema,
  adminSetRoleSchema,
  adminUpdateOperatorSchema,
  adminUpdateOrganizationSchema,
  auditLogQuerySchema,
  organizationIdParamSchema,
  pendingDoctorsQuerySchema,
  setDoctorStatusSchema,
  verifyDoctorSchema,
} from "./admin.schema.js";

const router = Router();

/** Every admin console endpoint is gated by the ADMIN role (Challenge 3). */
router.use(requireAuth, requireRole("ADMIN"));

// Static paths before parameterised ones.
router.get(
  "/doctors/pending",
  validate(pendingDoctorsQuerySchema, "query"),
  AdminController.pendingDoctors,
);
router.get("/doctors", validate(adminDoctorsQuerySchema, "query"), AdminController.listDoctors);
router.patch("/doctors/:id/verify", validate(verifyDoctorSchema), AdminController.reviewDoctor);
router.patch("/doctors/:id/status", validate(setDoctorStatusSchema), AdminController.setDoctorStatus);

// Operator account management — Admin-only, auth accounts are created server-side.
router.get("/operators", validate(adminOperatorsQuerySchema, "query"), AdminController.listOperators);
router.post("/operators", validate(adminCreateOperatorSchema), AdminController.createOperator);
router.get("/operators/:id", AdminController.getOperator);
router.patch("/operators/:id", validate(adminUpdateOperatorSchema), AdminController.updateOperator);
router.patch(
  "/operators/:id/status",
  validate(setDoctorStatusSchema),
  AdminController.setOperatorStatus,
);
router.delete("/operators/:id", AdminController.deleteOperator);

// Clinic & Hospital organization management — reuses Operator records (`operatorType: "Clinic"`).
router.get(
  "/organizations",
  validate(adminOrganizationsQuerySchema, "query"),
  AdminController.listOrganizations,
);
router.post(
  "/organizations",
  validate(adminCreateOrganizationSchema),
  AdminController.createOrganization,
);
router.get(
  "/organizations/:id",
  validate(organizationIdParamSchema, "params"),
  AdminController.getOrganization,
);
router.patch(
  "/organizations/:id",
  validate(organizationIdParamSchema, "params"),
  validate(adminUpdateOrganizationSchema),
  AdminController.updateOrganization,
);
router.patch(
  "/organizations/:id/status",
  validate(organizationIdParamSchema, "params"),
  validate(setDoctorStatusSchema),
  AdminController.setOrganizationStatus,
);
router.get(
  "/organizations/:id/branches",
  validate(organizationIdParamSchema, "params"),
  AdminController.listOrganizationBranches,
);

router.get("/users", validate(listUsersQuerySchema, "query"), AdminController.listUsers);
router.patch("/users/:id/role", validate(adminSetRoleSchema), AdminController.setUserRole);

router.get("/analytics", AdminController.getAnalytics);
router.get("/transactions/summary", AdminController.getTransactionsSummary);
router.get(
  "/transactions",
  validate(paymentQuerySchema, "query"),
  AdminController.listTransactions,
);
router.get(
  "/appointments",
  validate(adminAppointmentsQuerySchema, "query"),
  AdminController.listAppointments,
);
router.get("/audit-logs", validate(auditLogQuerySchema, "query"), AdminController.listAuditLogs);

// Prescription monitoring (read-only)
router.get(
  "/prescriptions",
  validate(prescriptionListQuerySchema, "query"),
  PrescriptionController.adminList,
);

// Patient review moderation
router.get("/reviews", validate(adminReviewQuerySchema, "query"), ReviewController.adminList);
router.patch(
  "/reviews/:id/moderation",
  validate(reviewIdParamSchema, "params"),
  validate(moderateReviewSchema),
  ReviewController.adminModerate,
);
router.delete(
  "/reviews/:id",
  validate(reviewIdParamSchema, "params"),
  ReviewController.adminDelete,
);

export const AdminRoutes = router;
