import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { PaymentController } from "./payment.controller.js";
import { initiatePaymentSchema, paymentCallbackSchema, paymentQuerySchema } from "./payment.schema.js";

const router = Router();

// Gateway callbacks are public but the gateway status is always re-verified.
router.post("/callback/success", validate(paymentCallbackSchema), PaymentController.success);
router.post("/callback/fail", validate(paymentCallbackSchema), PaymentController.fail);
router.post("/callback/cancel", validate(paymentCallbackSchema), PaymentController.cancel);

router.use(requireAuth);
router.post("/initiate", requireRole("USER"), validate(initiatePaymentSchema), PaymentController.initiate);
router.get("/mine", requireRole("USER"), validate(paymentQuerySchema, "query"), PaymentController.mine);
router.get("/admin/all", requireRole("ADMIN"), validate(paymentQuerySchema, "query"), PaymentController.all);
router.get("/:id/receipt", PaymentController.receipt);

export const PaymentRoutes = router;
