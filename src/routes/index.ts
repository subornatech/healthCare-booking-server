import { Router } from "express";

import { validate } from "../middlewares/validate.js";
import { OperatorController } from "../modules/operator/operator.controller.js";
import { searchOperatorsSchema } from "../modules/operator/operator.schema.js";
import { AdminRoutes } from "../modules/admin/admin.route.js";
import { AiRoutes } from "../modules/ai/ai.route.js";
import { AnalyticsRoutes } from "../modules/analytics/analytics.route.js";
import { AppointmentRoutes } from "../modules/appointment/appointment.route.js";
import { BranchRoutes } from "../modules/branch/branch.route.js";
import { ConsultationNoteRoutes } from "../modules/consultation-note/consultation-note.route.js";
import { DepartmentRoutes } from "../modules/department/department.route.js";
import { NotificationRoutes } from "../modules/notification/notification.route.js";
import { OperatorRoutes } from "../modules/operator/operator.route.js";
import { PaymentRoutes } from "../modules/payment/payment.route.js";
import { PrescriptionRoutes } from "../modules/prescription/prescription.route.js";
import { ReviewRoutes } from "../modules/review/review.route.js";
import { SlotRoutes } from "../modules/slot/slot.route.js";
import { SlotService } from "../modules/slot/slot.service.js";
import { sendSuccess } from "../shared/api-response.js";
import { asyncHandler } from "../shared/async-handler.js";
import { StatisticsRoutes } from "../modules/statistics/statistics.route.js";
import { TicketRoutes } from "../modules/ticket/ticket.route.js";
import { UploadRoutes } from "../modules/upload/upload.route.js";
import { UserRoutes } from "../modules/user/user.route.js";
import { VerificationRoutes } from "../modules/verification/verification.route.js";
import { WishlistRoutes } from "../modules/wishlist/wishlist.route.js";

const router = Router();

/** Thin `/doctors` alias reusing the existing Operator & Slot modules (no duplicate models/services). */
const doctorRoutes = Router();
doctorRoutes.get("/", validate(searchOperatorsSchema, "query"), OperatorController.getDoctors);
doctorRoutes.get("/featured", OperatorController.getFeatured);
doctorRoutes.get(
  "/:id/slots",
  asyncHandler(async (req, res) => {
    const mode = req.query.mode === "Online" || req.query.mode === "In-Person" ? req.query.mode : undefined;
    const branch = typeof req.query.branch === "string" && /^[0-9a-fA-F]{24}$/.test(req.query.branch)
      ? req.query.branch
      : undefined;
    const date = typeof req.query.date === "string" ? new Date(req.query.date) : undefined;
    const includeBooked = req.query.includeBooked === "true" || req.query.includeBooked === "1";
    const result = await SlotService.listPublic({
      operator: String(req.params.id),
      ...(mode ? { mode } : {}),
      ...(branch ? { branch } : {}),
      ...(date && !Number.isNaN(date.getTime()) ? { date } : {}),
      ...(includeBooked ? { includeBooked: true } : {}),
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    sendSuccess(res, result.items, { meta: result.meta });
  }),
);
doctorRoutes.get("/:id", OperatorController.getOperatorById);

/** Thin `/availability/:doctorId` alias reusing SlotService (no duplicate models/services). */
const availabilityRoutes = Router();
availabilityRoutes.get(
  "/:doctorId",
  asyncHandler(async (req, res) => {
    const mode = req.query.mode === "Online" || req.query.mode === "In-Person" ? req.query.mode : undefined;
    const rawBranch = typeof req.query.branchId === "string" ? req.query.branchId : req.query.branch;
    const branch = typeof rawBranch === "string" && /^[0-9a-fA-F]{24}$/.test(rawBranch)
      ? rawBranch
      : undefined;
    const date = typeof req.query.date === "string" ? new Date(req.query.date) : undefined;
    const includeBooked = req.query.includeBooked !== "false" && req.query.includeBooked !== "0";
    const result = await SlotService.listPublic({
      operator: String(req.params.doctorId),
      ...(mode ? { mode } : {}),
      ...(branch ? { branch } : {}),
      ...(date && !Number.isNaN(date.getTime()) ? { date } : {}),
      includeBooked,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    sendSuccess(res, result.items, { meta: result.meta });
  }),
);

/** Every module is registered here — add new modules beside the existing ones. */
const moduleRoutes = [
  { path: "/admin", route: AdminRoutes },
  { path: "/ai", route: AiRoutes },
  { path: "/analytics", route: AnalyticsRoutes },
  { path: "/appointments", route: AppointmentRoutes },
  { path: "/availability", route: availabilityRoutes },
  { path: "/branches", route: BranchRoutes },
  { path: "/departments", route: DepartmentRoutes },
  { path: "/doctors", route: doctorRoutes },
  { path: "/notes", route: ConsultationNoteRoutes },
  { path: "/notifications", route: NotificationRoutes },
  { path: "/operators", route: OperatorRoutes },
  { path: "/payments", route: PaymentRoutes },
  { path: "/prescriptions", route: PrescriptionRoutes },
  { path: "/reviews", route: ReviewRoutes },
  { path: "/slots", route: SlotRoutes },
  { path: "/statistics", route: StatisticsRoutes },
  { path: "/support-tickets", route: TicketRoutes },
  { path: "/tickets", route: TicketRoutes },
  { path: "/uploads", route: UploadRoutes },
  { path: "/users", route: UserRoutes },
  { path: "/verification", route: VerificationRoutes },
  { path: "/wishlist", route: WishlistRoutes },
];

moduleRoutes.forEach((moduleRoute) => {
  router.use(moduleRoute.path, moduleRoute.route);
});

export default router;
