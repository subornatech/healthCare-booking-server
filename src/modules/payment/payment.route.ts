import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate, validateRequest } from "../../middlewares/validate.js";
import { PaymentController } from "./payment.controller.js";
import { paymentCallbackSchema, paymentQuerySchema } from "./payment.schema.js";
import { PaymentValidation } from "./payment.validation.js";

const router = Router();

// Gateway callbacks are public but status is always re-verified server-to-server.
router.post("/callback/success", validate(paymentCallbackSchema), PaymentController.success);
router.post("/callback/fail", validate(paymentCallbackSchema), PaymentController.fail);
router.post("/callback/cancel", validate(paymentCallbackSchema), PaymentController.cancel);
router.post("/callback/ipn", validate(paymentCallbackSchema), PaymentController.ipn);

// Alias paths (`/api/payments/{success,fail,cancel,ipn}` & `/api/v1/payments/{...}`)
router.post("/success", validate(paymentCallbackSchema), PaymentController.success);
router.post("/fail", validate(paymentCallbackSchema), PaymentController.fail);
router.post("/cancel", validate(paymentCallbackSchema), PaymentController.cancel);
router.post("/ipn", validate(paymentCallbackSchema), PaymentController.ipn);

router.use(requireAuth);
router.post(
  "/initiate",
  requireRole("USER"),
  validateRequest(PaymentValidation.initiatePayment),
  PaymentController.initiate,
);
router.get("/mine", requireRole("USER"), validate(paymentQuerySchema, "query"), PaymentController.mine);
router.get("/my-payments", requireRole("USER"), validate(paymentQuerySchema, "query"), PaymentController.mine);
router.get("/by-transaction/:tranId", PaymentController.byTransaction);
router.get("/appointment/:appointmentId", PaymentController.byAppointment);
router.get("/admin/all", requireRole("ADMIN"), validate(paymentQuerySchema, "query"), PaymentController.all);
router.get("/:id/receipt", PaymentController.receipt);
router.get("/:id", PaymentController.receipt);

export const PaymentRoutes = router;
