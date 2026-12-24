import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { PaymentQueryInput } from "./payment.schema.js";
import { PaymentService } from "./payment.service.js";

const initiate = asyncHandler(async (req, res) => {
  sendSuccess(res, await PaymentService.initiate(req.auth as AuthContext, req.body.appointmentId), {
    status: 201,
    message: "Payment session created.",
  });
});

const success = asyncHandler(async (req, res) => {
  sendSuccess(res, await PaymentService.verify(req.body), { message: "Payment verified." });
});

const fail = asyncHandler(async (req, res) => {
  sendSuccess(res, await PaymentService.markFailure(req.body, "Failed"));
});

const cancel = asyncHandler(async (req, res) => {
  sendSuccess(res, await PaymentService.markFailure(req.body, "Cancelled"));
});

const mine = asyncHandler(async (req, res) => {
  const { items, meta } = await PaymentService.listMine(req.auth as AuthContext, req.query as PaymentQueryInput);
  sendSuccess(res, items, { meta });
});

const receipt = asyncHandler(async (req, res) => {
  sendSuccess(res, await PaymentService.receipt(req.auth as AuthContext, String(req.params.id)));
});

const all = asyncHandler(async (req, res) => {
  const { items, meta } = await PaymentService.listAll(req.query as PaymentQueryInput);
  sendSuccess(res, items, { meta });
});

export const PaymentController = { initiate, success, fail, cancel, mine, receipt, all };
