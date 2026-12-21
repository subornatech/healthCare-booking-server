import { Router } from "express";

import { AnalyticsRoutes } from "../modules/analytics/analytics.route";
import { AppointmentRoutes } from "../modules/appointment/appointment.route";
import { ConsultationNoteRoutes } from "../modules/consultation-note/consultation-note.route";
import { DepartmentRoutes } from "../modules/department/department.route";
import { NotificationRoutes } from "../modules/notification/notification.route";
import { OperatorRoutes } from "../modules/operator/operator.route";
import { PaymentRoutes } from "../modules/payment/payment.route";
import { PrescriptionRoutes } from "../modules/prescription/prescription.route";
import { ReviewRoutes } from "../modules/review/review.route";
import { SlotRoutes } from "../modules/slot/slot.route";
import { TicketRoutes } from "../modules/ticket/ticket.route";
import { UserRoutes } from "../modules/user/user.route";
import { VerificationRoutes } from "../modules/verification/verification.route";
import { WishlistRoutes } from "../modules/wishlist/wishlist.route";

const router = Router();

/** Every module is registered here — add new modules beside the existing ones. */
const moduleRoutes = [
  { path: "/analytics", route: AnalyticsRoutes },
  { path: "/appointments", route: AppointmentRoutes },
  { path: "/departments", route: DepartmentRoutes },
  { path: "/notes", route: ConsultationNoteRoutes },
  { path: "/notifications", route: NotificationRoutes },
  { path: "/operators", route: OperatorRoutes },
  { path: "/payments", route: PaymentRoutes },
  { path: "/prescriptions", route: PrescriptionRoutes },
  { path: "/reviews", route: ReviewRoutes },
  { path: "/slots", route: SlotRoutes },
  { path: "/tickets", route: TicketRoutes },
  { path: "/users", route: UserRoutes },
  { path: "/verification", route: VerificationRoutes },
  { path: "/wishlist", route: WishlistRoutes },
];

moduleRoutes.forEach((moduleRoute) => {
  router.use(moduleRoute.path, moduleRoute.route);
});

export default router;
