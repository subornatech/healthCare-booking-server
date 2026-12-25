import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { paymentQuerySchema } from "../payment/payment.schema.js";
import { listUsersQuerySchema } from "../user/user.schema.js";
import { AdminController } from "./admin.controller.js";
import {
  adminAppointmentsQuerySchema,
  adminDoctorsQuerySchema,
  adminSetRoleSchema,
  auditLogQuerySchema,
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

router.get("/users", validate(listUsersQuerySchema, "query"), AdminController.listUsers);
router.patch("/users/:id/role", validate(adminSetRoleSchema), AdminController.setUserRole);

router.get("/analytics", AdminController.getAnalytics);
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

export const AdminRoutes = router;
