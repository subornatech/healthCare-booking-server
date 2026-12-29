import { Router } from "express";

import { validate } from "../middlewares/validate.js";
import { OperatorController } from "../modules/operator/operator.controller.js";
import { searchOperatorsSchema } from "../modules/operator/operator.schema.js";
import { AdminRoutes } from "../modules/admin/admin.route.js";
import { AiRoutes } from "../modules/ai/ai.route.js";
import { AnalyticsRoutes } from "../modules/analytics/analytics.route.js";
import { AppointmentRoutes } from "../modules/appointment/appointment.route.js";
import { ConsultationNoteRoutes } from "../modules/consultation-note/consultation-note.route.js";
import { DepartmentRoutes } from "../modules/department/department.route.js";
import { NotificationRoutes } from "../modules/notification/notification.route.js";
import { OperatorRoutes } from "../modules/operator/operator.route.js";
import { PaymentRoutes } from "../modules/payment/payment.route.js";
import { PrescriptionRoutes } from "../modules/prescription/prescription.route.js";
import { ReviewRoutes } from "../modules/review/review.route.js";
import { SlotRoutes } from "../modules/slot/slot.route.js";
import { StatisticsRoutes } from "../modules/statistics/statistics.route.js";
import { TicketRoutes } from "../modules/ticket/ticket.route.js";
import { UploadRoutes } from "../modules/upload/upload.route.js";
import { UserRoutes } from "../modules/user/user.route.js";
import { VerificationRoutes } from "../modules/verification/verification.route.js";
import { WishlistRoutes } from "../modules/wishlist/wishlist.route.js";

const router = Router();

/** Thin `/doctors` alias reusing the existing Operator module (no duplicate models/services). */
const doctorRoutes = Router();
doctorRoutes.get("/", validate(searchOperatorsSchema, "query"), OperatorController.getDoctors);
doctorRoutes.get("/featured", OperatorController.getFeatured);
doctorRoutes.get("/:id", OperatorController.getOperatorById);

/** Every module is registered here — add new modules beside the existing ones. */
const moduleRoutes = [
  { path: "/admin", route: AdminRoutes },
  { path: "/ai", route: AiRoutes },
  { path: "/analytics", route: AnalyticsRoutes },
  { path: "/appointments", route: AppointmentRoutes },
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
