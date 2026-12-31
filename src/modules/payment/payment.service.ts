import { randomBytes } from "node:crypto";
import type { Types } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import env from "../../config/env.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { AppointmentService } from "../appointment/appointment.service.js";
import { Appointment } from "../appointment/appointment.model.js";
import { User } from "../user/user.model.js";
import { Payment } from "./payment.model.js";
import type { PaymentCallbackInput, PaymentQueryInput } from "./payment.schema.js";

const GATEWAY = "sslcommerz";
const callbackUrl = (path: string) => `${env.PUBLIC_API_URL}/api/v1/payments/callback/${path}`;

function gatewayConfig() {
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) {
    throw AppError.serviceUnavailable(
      "PAYMENT_NOT_CONFIGURED",
      "Payments are not configured on this server yet.",
    );
  }
  const defaultBase = env.SSLCOMMERZ_IS_LIVE
    ? "https://securepay.sslcommerz.com"
    : "https://sandbox.sslcommerz.com";
  return {
    storeId: env.SSLCOMMERZ_STORE_ID,
    storePassword: env.SSLCOMMERZ_STORE_PASSWORD,
    base: (env.SSLCOMMERZ_BASE_URL ?? defaultBase).replace(/\/$/, ""),
  };
}

/** Idempotent initiation: repeated calls for the same unpaid booking reuse its record. */
const initiate = async (actor: AuthContext, appointmentId: Types.ObjectId | string) => {
  const config = gatewayConfig();
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (String(appointment.patient) !== String(actor.userId)) {
    throw AppError.forbidden("This appointment does not belong to you.");
  }
  if (appointment.status === "Cancelled") {
    throw AppError.conflict("APPOINTMENT_CANCELLED", "A cancelled appointment cannot be paid.");
  }

  const existing = await Payment.findOne({ appointment: appointment._id });
  if (existing?.status === "Paid") {
    throw AppError.conflict("ALREADY_PAID", "This appointment has already been paid.");
  }

  const patient = await User.findById(actor.userId).lean();
  if (!patient) throw AppError.notFound("User not found.", "USER_NOT_FOUND");

  const isRetry = existing?.status === "Failed" || existing?.status === "Cancelled";
  const bookingReference = existing?.bookingReference ?? `BK-${Date.now()}-${randomBytes(3).toString("hex")}`;
  const transactionId =
    existing && !isRetry
      ? existing.transactionId
      : `TX-${bookingReference}-${randomBytes(2).toString("hex")}`;
  const form = new URLSearchParams({
    store_id: config.storeId,
    store_passwd: config.storePassword,
    total_amount: String(appointment.consultationFee),
    currency: "BDT",
    tran_id: transactionId,
    success_url: callbackUrl("success"),
    fail_url: callbackUrl("fail"),
    cancel_url: callbackUrl("cancel"),
    ipn_url: callbackUrl("ipn"),
    cus_name: patient.name,
    cus_email: patient.email,
    cus_phone: patient.phone || "N/A",
    cus_add1: "N/A",
    cus_city: "N/A",
    cus_country: "Bangladesh",
    shipping_method: "NO",
    product_name: "CareSync Consultation",
    product_category: "Healthcare",
    product_profile: "general",
    value_a: String(appointment._id),
    value_b: String(actor.userId),
  });

  const response = await fetch(`${config.base}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw AppError.serviceUnavailable("PAYMENT_GATEWAY_ERROR", "The payment gateway is unavailable.");

  const gateway = (await response.json()) as {
    status?: string;
    GatewayPageURL?: string;
    sessionkey?: string;
    failedreason?: string;
  };
  if (gateway.status !== "SUCCESS" || !gateway.GatewayPageURL) {
    throw AppError.serviceUnavailable(
      "PAYMENT_INIT_FAILED",
      gateway.failedreason || "The payment session could not be created.",
    );
  }

  const payment = existing
    ? await Payment.findByIdAndUpdate(
        existing._id,
        {
          $set: {
            transactionId,
            amount: appointment.consultationFee,
            status: "Initiated",
            validationStatus: "Pending",
            failureReason: "",
            gatewayResponse: { sessionkey: gateway.sessionkey },
          },
        },
        { returnDocument: "after" },
      )
    : await Payment.create({
        appointment: appointment._id,
        patient: actor.userId,
        transactionId,
        bookingReference,
        amount: appointment.consultationFee,
        currency: "BDT",
        status: "Initiated",
        validationStatus: "Pending",
        gateway: GATEWAY,
        gatewayResponse: { sessionkey: gateway.sessionkey },
      });

  return { gatewayUrl: gateway.GatewayPageURL, payment };
};

/** Server-to-server status lookup. Never trust the redirect's query params. */
async function gatewayStatus(config: ReturnType<typeof gatewayConfig>, valId: string) {
  const url = new URL(`${config.base}/validator/api/validationserverAPI.php`);
  url.searchParams.set("val_id", valId);
  url.searchParams.set("store_id", config.storeId);
  url.searchParams.set("store_passwd", config.storePassword);
  url.searchParams.set("format", "json");

  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw AppError.serviceUnavailable("PAYMENT_GATEWAY_ERROR", "The payment gateway is unavailable.");
  return (await response.json()) as {
    status?: string;
    tran_id?: string;
    amount?: string | number;
    currency?: string;
    bank_tran_id?: string;
    card_type?: string;
    card_issuer?: string;
  };
}

const verify = async (payload: PaymentCallbackInput) => {
  const config = gatewayConfig();
  if (!payload.val_id) throw AppError.badRequest("MISSING_VAL_ID", "A validation id is required.");

  const payment = await Payment.findOne({ transactionId: payload.tran_id });
  if (!payment) throw AppError.notFound("Payment not found.", "PAYMENT_NOT_FOUND");
  if (payment.status === "Paid") return payment; // idempotent IPN / double redirect

  const result = await gatewayStatus(config, payload.val_id);
  if (
    (result.status !== "VALID" && result.status !== "VALIDATED") ||
    result.tran_id !== payment.transactionId
  ) {
    throw AppError.badRequest("PAYMENT_INVALID", "The gateway could not validate this transaction.");
  }
  if (Math.abs(Number(result.amount) - payment.amount) > 0.01 || result.currency !== payment.currency) {
    throw AppError.badRequest("PAYMENT_AMOUNT_MISMATCH", "The paid amount does not match the appointment fee.");
  }

  const paymentMethod = result.card_type || result.card_issuer || "";
  const gatewayTransactionId = result.bank_tran_id || payload.val_id;

  // Atomic transition prevents duplicate processing when redirect + IPN race.
  const updated = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $ne: "Paid" } },
    {
      $set: {
        status: "Paid",
        validationStatus: "Valid",
        paidAt: new Date(),
        gatewayTransactionId,
        paymentMethod,
        failureReason: "",
        // Keep only non-sensitive gateway fields.
        gatewayResponse: {
          bank_tran_id: result.bank_tran_id,
          card_type: result.card_type,
          val_id: payload.val_id,
        },
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    const alreadyPaid = await Payment.findById(payment._id);
    if (alreadyPaid) return alreadyPaid;
    throw AppError.notFound("Payment not found.", "PAYMENT_NOT_FOUND");
  }

  await AppointmentService.confirmAfterPayment(updated.appointment);
  return updated;
};

const markFailure = async (payload: PaymentCallbackInput, outcome: "Failed" | "Cancelled") => {
  const config = gatewayConfig();
  const payment = await Payment.findOne({ transactionId: payload.tran_id });
  if (!payment) throw AppError.notFound("Payment not found.", "PAYMENT_NOT_FOUND");
  if (payment.status === "Paid") {
    throw AppError.conflict("ALREADY_PAID", "A paid transaction cannot be failed or cancelled.");
  }
  if (payment.status === outcome) return payment; // idempotent

  if (payload.val_id) {
    const result = await gatewayStatus(config, payload.val_id);
    if (result.status === "VALID" || result.status === "VALIDATED") {
      throw AppError.conflict("PAYMENT_VALID", "The gateway reports this transaction as valid.");
    }
  }

  payment.status = outcome;
  payment.validationStatus = "Invalid";
  payment.failureReason = outcome === "Cancelled" ? "Cancelled at the gateway" : "Payment failed at the gateway";
  await payment.save();
  await AppointmentService.cancelAfterPaymentFailure(
    payment.appointment,
    payment.failureReason,
  );
  return payment;
};

function buildPaymentFilter(query: PaymentQueryInput): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  const gateway = query.gateway ?? query.provider;
  if (gateway) filter.gateway = gateway;
  if (query.from || query.to) {
    filter.createdAt = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  }
  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ transactionId: regex }, { bookingReference: regex }];
  }
  return filter;
}

/** Populate the doctor/appointment context used by history tables and receipts. */
const PAYMENT_POPULATE = [
  { path: "patient", select: "name email phone image" },
  {
    path: "appointment",
    select: "date startTime endTime status mode consultationFee paymentStatus operator",
    populate: {
      path: "operator",
      select: "name specialization operatorType clinicName city profileImage registrationNumber",
    },
  },
];

// `gatewayResponse` can hold gateway session keys/validation ids — never return it.
const listMine = async (actor: AuthContext, query: PaymentQueryInput) => {
  const pagination = parsePagination(query);
  const filter = { ...buildPaymentFilter(query), patient: actor.userId };
  const [items, total] = await Promise.all([
    Payment.find(filter)
      .select("-gatewayResponse")
      .populate(PAYMENT_POPULATE)
      .sort({ createdAt: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const receipt = async (actor: AuthContext, id: string) => {
  const raw = await Payment.findById(id).select("patient").lean();
  if (!raw) throw AppError.notFound("Payment not found.", "PAYMENT_NOT_FOUND");
  if (String(raw.patient) !== String(actor.userId) && actor.role !== "ADMIN") {
    throw AppError.forbidden("You cannot view this receipt.");
  }
  const payment = await Payment.findById(id)
    .select("-gatewayResponse")
    .populate(PAYMENT_POPULATE)
    .lean();
  if (!payment) throw AppError.notFound("Payment not found.", "PAYMENT_NOT_FOUND");
  return payment;
};

/** Fetch a single payment record by transactionId — strictly owner or ADMIN. */
const getByTransactionId = async (actor: AuthContext, transactionId: string) => {
  const raw = await Payment.findOne({ transactionId }).select("patient").lean();
  if (!raw) throw AppError.notFound("Payment not found.", "PAYMENT_NOT_FOUND");
  if (String(raw.patient) !== String(actor.userId) && actor.role !== "ADMIN") {
    throw AppError.forbidden("You cannot view this transaction.");
  }
  const payment = await Payment.findOne({ transactionId })
    .select("-gatewayResponse")
    .populate(PAYMENT_POPULATE)
    .lean();
  if (!payment) throw AppError.notFound("Payment not found.", "PAYMENT_NOT_FOUND");
  return payment;
};

/** Admin transaction audit — all gateway records, filterable, no gateway secrets. */
const listAll = async (query: PaymentQueryInput) => {
  const pagination = parsePagination(query);
  const filter = buildPaymentFilter(query);
  const [items, total] = await Promise.all([
    Payment.find(filter)
      .select("-gatewayResponse")
      .populate(PAYMENT_POPULATE)
      .sort({ createdAt: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

/** Admin revenue & transaction status summary via MongoDB aggregation. */
const getSummary = async () => {
  const [stats] = await Payment.aggregate<{
    totalPaidRevenue: number;
    paidCount: number;
    pendingCount: number;
    failedCount: number;
    cancelledCount: number;
    refundedCount: number;
    totalCount: number;
  }>([
    {
      $group: {
        _id: null,
        totalPaidRevenue: {
          $sum: { $cond: [{ $eq: ["$status", "Paid"] }, "$amount", 0] },
        },
        paidCount: { $sum: { $cond: [{ $eq: ["$status", "Paid"] }, 1, 0] } },
        pendingCount: { $sum: { $cond: [{ $eq: ["$status", "Initiated"] }, 1, 0] } },
        failedCount: { $sum: { $cond: [{ $eq: ["$status", "Failed"] }, 1, 0] } },
        cancelledCount: { $sum: { $cond: [{ $eq: ["$status", "Cancelled"] }, 1, 0] } },
        refundedCount: { $sum: { $cond: [{ $eq: ["$status", "Refunded"] }, 1, 0] } },
        totalCount: { $sum: 1 },
      },
    },
    { $project: { _id: 0 } },
  ]);

  return (
    stats ?? {
      totalPaidRevenue: 0,
      paidCount: 0,
      pendingCount: 0,
      failedCount: 0,
      cancelledCount: 0,
      refundedCount: 0,
      totalCount: 0,
    }
  );
};

export const PaymentService = {
  initiate,
  verify,
  markFailure,
  listMine,
  receipt,
  getByTransactionId,
  listAll,
  getSummary,
};
