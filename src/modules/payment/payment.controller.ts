import type { Request, Response } from "express";
import { frontendUrl } from "../../config/env.js";
import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { PaymentQueryInput } from "./payment.schema.js";
import { PaymentService } from "./payment.service.js";

function wantsHtmlRedirect(req: Request): boolean {
  const accept = req.headers.accept ?? "";
  return accept.includes("text/html") && !accept.includes("application/json");
}

function redirectPaymentResult(res: Response, page: "success" | "fail" | "cancel", tranId?: string) {
  const params = new URLSearchParams();
  if (tranId) params.set("tran_id", tranId);
  const query = params.toString();
  res.redirect(303, `${frontendUrl}/payment/${page}${query ? `?${query}` : ""}`);
}

const initiate = asyncHandler(async (req, res) => {
  const { gatewayUrl, payment } = await PaymentService.initiate(
    req.auth as AuthContext,
    req.body.appointmentId,
  );

  sendSuccess(
    res,
    {
      paymentId: String(payment._id),
      transactionId: payment.transactionId,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status === "Initiated" ? "PENDING" : payment.status.toUpperCase(),
      gatewayUrl,
    },
    {
      status: 201,
      message: "Payment initialized successfully",
    },
  );
});

const success = asyncHandler(async (req, res) => {
  try {
    const payment = await PaymentService.verify(req.body);
    if (wantsHtmlRedirect(req)) {
      redirectPaymentResult(res, "success", payment.transactionId);
      return;
    }
    sendSuccess(res, payment, { message: "Payment verified." });
  } catch (error) {
    if (wantsHtmlRedirect(req)) {
      redirectPaymentResult(res, "fail", typeof req.body?.tran_id === "string" ? req.body.tran_id : undefined);
      return;
    }
    throw error;
  }
});

const fail = asyncHandler(async (req, res) => {
  try {
    const payment = await PaymentService.markFailure(req.body, "Failed");
    if (wantsHtmlRedirect(req)) {
      redirectPaymentResult(res, "fail", payment.transactionId);
      return;
    }
    sendSuccess(res, payment);
  } catch (error) {
    if (wantsHtmlRedirect(req)) {
      redirectPaymentResult(res, "fail", typeof req.body?.tran_id === "string" ? req.body.tran_id : undefined);
      return;
    }
    throw error;
  }
});

const cancel = asyncHandler(async (req, res) => {
  try {
    const payment = await PaymentService.markFailure(req.body, "Cancelled");
    if (wantsHtmlRedirect(req)) {
      redirectPaymentResult(res, "cancel", payment.transactionId);
      return;
    }
    sendSuccess(res, payment);
  } catch (error) {
    if (wantsHtmlRedirect(req)) {
      redirectPaymentResult(res, "cancel", typeof req.body?.tran_id === "string" ? req.body.tran_id : undefined);
      return;
    }
    throw error;
  }
});

/** Server-to-server IPN webhook — always JSON, idempotent via `verify` / `markFailure`. */
const ipn = asyncHandler(async (req, res) => {
  const status = String(req.body?.status ?? "").toUpperCase();
  if (status === "VALID" || status === "VALIDATED") {
    sendSuccess(res, await PaymentService.verify(req.body), { message: "IPN payment verified." });
    return;
  }
  if (status === "FAILED" || status === "INVALID_TRANSACTION") {
    sendSuccess(res, await PaymentService.markFailure(req.body, "Failed"), { message: "IPN failure recorded." });
    return;
  }
  if (status === "CANCELLED") {
    sendSuccess(res, await PaymentService.markFailure(req.body, "Cancelled"), { message: "IPN cancellation recorded." });
    return;
  }
  sendSuccess(res, { acknowledged: true, status: status || "UNKNOWN" });
});

const mine = asyncHandler(async (req, res) => {
  const { items, meta } = await PaymentService.listMine(req.auth as AuthContext, req.query as PaymentQueryInput);
  sendSuccess(res, items, { meta });
});

const receipt = asyncHandler(async (req, res) => {
  sendSuccess(res, await PaymentService.receipt(req.auth as AuthContext, String(req.params.id)));
});

const byTransaction = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await PaymentService.getByTransactionId(req.auth as AuthContext, String(req.params.tranId)),
  );
});

const byAppointment = asyncHandler(async (req, res) => {
  sendSuccess(
    res,
    await PaymentService.listByAppointment(req.auth as AuthContext, String(req.params.appointmentId)),
  );
});

const all = asyncHandler(async (req, res) => {
  const { items, meta } = await PaymentService.listAll(req.query as PaymentQueryInput);
  sendSuccess(res, items, { meta });
});

export const PaymentController = {
  initiate,
  success,
  fail,
  cancel,
  ipn,
  mine,
  receipt,
  byTransaction,
  byAppointment,
  all,
};
