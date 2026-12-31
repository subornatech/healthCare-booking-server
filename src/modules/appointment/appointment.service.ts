import { Types, type PipelineStage, type QueryFilter } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { Branch } from "../branch/branch.model.js";
import type { NotificationType } from "../notification/notification.interface.js";
import { NotificationService } from "../notification/notification.service.js";
import { Operator } from "../operator/operator.model.js";
import { OperatorService } from "../operator/operator.service.js";
import { Payment } from "../payment/payment.model.js";
import { Slot } from "../slot/slot.model.js";
import { SlotService, dayStart } from "../slot/slot.service.js";
import type { IAppointment } from "./appointment.interface.js";
import { Appointment } from "./appointment.model.js";
import type {
  AdminAppointmentListQueryInput,
  AppointmentQueryInput,
  CreateAppointmentInput,
  OperatorPatientsQueryInput,
  QueueQueryInput,
  RescheduleAppointmentInput,
} from "./appointment.schema.js";

type AppointmentFilter = QueryFilter<IAppointment>;

async function notify(recipient: Types.ObjectId | string, type: NotificationType, title: string, message: string, data?: object) {
  try {
    await NotificationService.create({
      recipient: String(recipient),
      type,
      title,
      message,
      ...(data ? { data: data as Record<string, unknown> } : {}),
    });
  } catch {
    // A failed notification must never roll back an appointment or payment.
  }
}

/**
 * Challenge 2 — atomic slot claim.
 * A read-then-write check would race; findOneAndUpdate on `status: Available`
 * lets exactly one concurrent request win. The unique slot index is the
 * backstop. The appointment is Pending until payment is verified.
 */
const create = async (actor: AuthContext, payload: CreateAppointmentInput) => {
  if (actor.role !== "USER") throw AppError.forbidden("Only patients can book appointments.");

  const slot = await Slot.findById(payload.slotId);
  if (!slot) throw AppError.notFound("Slot not found.", "SLOT_NOT_FOUND");
  if (slot.status !== "Available") {
    throw AppError.conflict("SLOT_CONFLICT", "That slot has already been booked.", [
      { path: "slotId", message: "No longer available" },
    ]);
  }

  if (dayStart(slot.date).getTime() < dayStart(new Date()).getTime()) {
    throw AppError.unprocessable("SLOT_IN_PAST", "Cannot book an appointment in the past.");
  }

  const host = await Operator.findById(slot.operator)
    .select("isActive isVerified modes consultationFee branch")
    .lean();
  if (!host || host.isActive === false || host.isVerified !== true) {
    throw AppError.conflict(
      "OPERATOR_UNAVAILABLE",
      "This specialist is not currently verified or accepting appointments.",
    );
  }
  if (host.modes && host.modes.length > 0 && !host.modes.includes(slot.mode)) {
    throw AppError.unprocessable(
      "MODE_NOT_SUPPORTED",
      `This specialist does not currently offer ${slot.mode} consultations.`,
    );
  }
  if (slot.branch) {
    const branch = await Branch.findById(slot.branch).select("status").lean();
    if (!branch || branch.status !== "Active") {
      throw AppError.conflict(
        "BRANCH_UNAVAILABLE",
        "The selected branch is not currently active.",
      );
    }
  }

  // Prevent the same patient from holding duplicate or overlapping active bookings.
  const overlapping = await Appointment.exists({
    patient: actor.userId,
    date: slot.date,
    startTime: { $lt: slot.endTime },
    endTime: { $gt: slot.startTime },
    status: { $in: ["Pending", "Confirmed", "InProgress"] },
  });
  if (overlapping) {
    throw AppError.conflict(
      "OVERLAPPING_APPOINTMENT",
      "You already have an appointment booked during this time window.",
      [{ path: "slotId", message: "Overlaps an existing booking" }],
    );
  }

  const claimed = await SlotService.claim(slot._id);
  if (!claimed) throw AppError.conflict("SLOT_CONFLICT", "That slot has already been booked.");

  const serverFee =
    typeof slot.consultationFee === "number" && slot.consultationFee >= 0
      ? slot.consultationFee
      : typeof host.consultationFee === "number" && host.consultationFee >= 0
        ? host.consultationFee
        : 0;

  try {
    const appointment = await Appointment.create({
      patient: actor.userId,
      operator: slot.operator,
      slot: slot._id,
      ...(slot.branch ? { branch: slot.branch } : {}),
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      consultationFee: serverFee,
      mode: slot.mode,
      symptoms: payload.symptoms ?? "",
      patientNotes: payload.patientNotes ?? "",
      ...(payload.patientAge !== undefined ? { patientAge: payload.patientAge } : {}),
      ...(payload.patientGender ? { patientGender: payload.patientGender } : {}),
      status: "Pending",
      paymentStatus: "Unpaid",
      attended: false,
      videoRoomId: "",
    });

    const operator = await Operator.findById(slot.operator).select("userId name").lean();
    if (operator) {
      await notify(
        operator.userId,
        "APPOINTMENT_CREATED",
        "New appointment request",
        `A patient requested ${slot.startTime} on ${slot.date.toISOString().slice(0, 10)}.`,
        { appointmentId: String(appointment._id) },
      );
    }
    return appointment;
  } catch (error) {
    await SlotService.release(slot._id);
    throw error;
  }
};

const getById = async (actor: AuthContext, id: string) => {
  const appointment = await Appointment.findById(id)
    .populate("patient", "name email image phone")
    .populate("operator", "name specialization operatorType city profileImage clinicName")
    .populate("branch", "name code city address phone openTime closeTime status")
    .populate("slot", "startTime endTime mode status")
    .lean();
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");

  const isOwner = String(appointment.patient._id ?? appointment.patient) === String(actor.userId);
  const operator = await OperatorService.resolveForUser(actor.userId);
  const isAssigned = !!operator && String(appointment.operator._id ?? appointment.operator) === String(operator._id);
  if (!isOwner && !isAssigned && actor.role !== "ADMIN") {
    throw AppError.forbidden("You cannot view this appointment.");
  }

  const payment =
    (await Payment.findOne({ appointment: appointment._id, status: "Paid" })
      .select("bookingReference transactionId amount currency status gateway paymentMethod paidAt")
      .lean()) ??
    (await Payment.findOne({ appointment: appointment._id })
      .sort({ createdAt: -1 })
      .select("bookingReference transactionId amount currency status gateway paymentMethod paidAt")
      .lean());

  return payment ? { ...appointment, payment } : appointment;
};

const listMine = async (actor: AuthContext, query: AppointmentQueryInput) => {
  const pagination = parsePagination(query);
  const filter: AppointmentFilter = { patient: actor.userId };
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    filter.date = {
      ...(query.from ? { $gte: dayStart(query.from) } : {}),
      ...(query.to ? { $lte: dayStart(query.to) } : {}),
    };
  }

  const [items, total] = await Promise.all([
    Appointment.find(filter)
      .populate("operator", "name specialization operatorType city profileImage clinicName organizationType")
      .populate("branch", "name code city address phone openTime closeTime status")
      .sort({ date: -1, startTime: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Appointment.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const listAllAdmin = async (query: AdminAppointmentListQueryInput) => {
  const pagination = parsePagination(query);
  const filter: AppointmentFilter = {};
  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.operator) filter.operator = new Types.ObjectId(query.operator);
  if (query.branch) filter.branch = new Types.ObjectId(query.branch);
  if (query.from || query.to) {
    filter.date = {
      ...(query.from ? { $gte: dayStart(query.from) } : {}),
      ...(query.to ? { $lte: dayStart(query.to) } : {}),
    };
  }

  const [items, total] = await Promise.all([
    Appointment.find(filter)
      .populate("patient", "name email phone image")
      .populate("operator", "name specialization operatorType city clinicName organizationType")
      .populate("branch", "name code city address")
      .populate("slot", "startTime endTime mode status")
      .sort({ date: -1, startTime: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Appointment.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const mySummary = async (actor: AuthContext) => {
  const rows = await Appointment.aggregate<{ _id: string; count: number }>([
    { $match: { patient: actor.userId } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map((row) => [row._id, row.count]));
  const pending = counts.get("Pending") ?? 0;
  const confirmed = counts.get("Confirmed") ?? 0;
  const inProgress = counts.get("InProgress") ?? 0;
  const completed = counts.get("Completed") ?? 0;
  const cancelled = counts.get("Cancelled") ?? 0;

  return {
    total: pending + confirmed + inProgress + completed + cancelled,
    pending,
    confirmed,
    inProgress,
    completed,
    cancelled,
  };
};

/**
 * Patient reschedules a Pending/Confirmed appointment to another available slot
 * with the same specialist using an atomic claim so concurrent bookings never race.
 */
const reschedule = async (
  actor: AuthContext,
  id: string,
  payload: RescheduleAppointmentInput,
) => {
  const appointment = await Appointment.findById(id);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (String(appointment.patient) !== String(actor.userId)) {
    throw AppError.forbidden("Only the patient who booked can reschedule this appointment.");
  }
  if (appointment.status !== "Pending" && appointment.status !== "Confirmed") {
    throw AppError.conflict(
      "APPOINTMENT_NOT_RESCHEDULABLE",
      "Only pending or confirmed appointments can be rescheduled.",
    );
  }
  if (String(appointment.slot) === payload.slotId) {
    throw AppError.conflict("SAME_SLOT", "Please choose a different time slot.");
  }

  const nextSlot = await Slot.findById(payload.slotId);
  if (!nextSlot) throw AppError.notFound("Selected slot not found.", "SLOT_NOT_FOUND");
  if (String(nextSlot.operator) !== String(appointment.operator)) {
    throw AppError.badRequest(
      "SLOT_OPERATOR_MISMATCH",
      "You can only reschedule to another slot with the same doctor.",
    );
  }
  if (dayStart(nextSlot.date).getTime() < dayStart(new Date()).getTime()) {
    throw AppError.unprocessable("SLOT_IN_PAST", "Choose a future slot to reschedule.");
  }
  if (nextSlot.status !== "Available") {
    throw AppError.conflict("SLOT_CONFLICT", "That slot is no longer available.");
  }

  const claimed = await SlotService.claim(nextSlot._id);
  if (!claimed) {
    throw AppError.conflict("SLOT_CONFLICT", "That slot has already been booked.");
  }

  const previousSlotId = appointment.slot;
  try {
    appointment.slot = nextSlot._id;
    appointment.branch = nextSlot.branch ?? undefined;
    appointment.date = nextSlot.date;
    appointment.startTime = nextSlot.startTime;
    appointment.endTime = nextSlot.endTime;
    appointment.mode = nextSlot.mode;
    appointment.consultationFee = nextSlot.consultationFee;
    await appointment.save();
  } catch (error) {
    await SlotService.release(nextSlot._id);
    throw error;
  }

  await SlotService.release(previousSlotId);

  const operator = await Operator.findById(appointment.operator).select("userId name").lean();
  if (operator) {
    await notify(
      operator.userId,
      "QUEUE_UPDATED",
      "Appointment rescheduled",
      `A patient rescheduled to ${nextSlot.startTime} on ${nextSlot.date.toISOString().slice(0, 10)}.${payload.reason ? ` Reason: ${payload.reason}` : ""}`,
      { appointmentId: String(appointment._id) },
    );
  }

  return Appointment.findById(appointment._id)
    .populate("operator", "name specialization operatorType city profileImage clinicName organizationType")
    .populate("branch", "name code city address phone openTime closeTime status")
    .populate("slot", "startTime endTime mode status")
    .lean();
};

const getReceipt = async (actor: AuthContext, id: string) => {
  const appointment = await Appointment.findById(id)
    .populate("patient", "name email phone image")
    .populate("operator", "name specialization operatorType city clinicName organizationType email phone")
    .populate("branch", "name code city address phone email openTime closeTime")
    .lean();
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");

  const patientId = String(
    (appointment.patient as { _id?: Types.ObjectId } | Types.ObjectId)?._id ?? appointment.patient,
  );
  if (patientId !== String(actor.userId) && actor.role !== "ADMIN") {
    throw AppError.forbidden("You cannot access this payment receipt.");
  }

  const payment = await Payment.findOne({ appointment: appointment._id }).lean();
  if (!payment) {
    throw AppError.notFound("No payment receipt is available for this appointment yet.", "RECEIPT_NOT_FOUND");
  }

  return {
    receiptNumber: `RCPT-${payment.bookingReference || String(payment._id).slice(-8).toUpperCase()}`,
    transactionId: payment.transactionId,
    bookingReference: payment.bookingReference,
    amount: payment.amount,
    currency: payment.currency || "BDT",
    status: payment.status,
    validationStatus: payment.validationStatus,
    gateway: payment.gateway,
    paymentMethod: payment.paymentMethod || "",
    paidAt: payment.paidAt ?? null,
    patient: appointment.patient,
    operator: appointment.operator,
    branch: appointment.branch ?? null,
    appointment: {
      _id: String(appointment._id),
      date: appointment.date,
      startTime: appointment.startTime,
      endTime: appointment.endTime,
      mode: appointment.mode,
      status: appointment.status,
      paymentStatus: appointment.paymentStatus,
      consultationFee: appointment.consultationFee,
    },
  };
};

const operatorQueue = async (actor: AuthContext, query: QueueQueryInput) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const day = dayStart(query.date ?? new Date());
  const nextDay = new Date(day);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);

  return Appointment.find({
    operator: operator._id,
    date: { $gte: day, $lt: nextDay },
    status: { $ne: "Cancelled" },
  })
    .populate("patient", "name email image phone")
    .populate("slot", "startTime endTime mode status")
    .sort({ startTime: 1, _id: 1 })
    .lean();
};

/**
 * Patients who have booked with the authenticated operator, with visit counts
 * and the symptom logs the patient submitted for this operator only.
 * Least privilege: no other operator's records are ever exposed.
 */
const listOperatorPatients = async (actor: AuthContext, query: OperatorPatientsQueryInput) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const pagination = parsePagination(query);
  const search = query.search?.trim();

  const pipeline: PipelineStage[] = [
    { $match: { operator: operator._id } },
    { $sort: { date: -1, startTime: -1, _id: 1 } },
    {
      $group: {
        _id: "$patient",
        totalAppointments: { $sum: 1 },
        completedAppointments: {
          $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
        },
        cancelledAppointments: {
          $sum: { $cond: [{ $eq: ["$status", "Cancelled"] }, 1, 0] },
        },
        lastAppointment: {
          $first: {
            appointmentId: "$_id",
            date: "$date",
            startTime: "$startTime",
            endTime: "$endTime",
            status: "$status",
            mode: "$mode",
          },
        },
        symptomLogs: {
          $push: {
            $cond: [
              { $and: [{ $ne: ["$symptoms", ""] }, { $ne: ["$symptoms", null] }] },
              {
                appointmentId: "$_id",
                date: "$date",
                status: "$status",
                symptoms: "$symptoms",
              },
              "$$REMOVE",
            ],
          },
        },
      },
    },
    {
      $lookup: {
        from: "user",
        localField: "_id",
        foreignField: "_id",
        as: "patient",
      },
    },
    { $unwind: { path: "$patient", preserveNullAndEmptyArrays: true } },
  ];

  if (search) {
    const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    pipeline.push({
      $match: {
        $or: [
          { "patient.name": regex },
          { "patient.email": regex },
          { "patient.phone": regex },
        ],
      },
    });
  }

  pipeline.push({
    $project: {
      _id: 0,
      patient: {
        _id: "$patient._id",
        name: "$patient.name",
        email: "$patient.email",
        phone: "$patient.phone",
        image: "$patient.image",
      },
      totalAppointments: 1,
      completedAppointments: 1,
      cancelledAppointments: 1,
      lastAppointment: 1,
      symptomLogs: { $slice: ["$symptomLogs", 5] },
    },
  });
  pipeline.push({ $sort: { "lastAppointment.date": -1, "patient.name": 1 } });
  pipeline.push({
    $facet: {
      items: [{ $skip: pagination.skip }, { $limit: pagination.limit }],
      total: [{ $count: "count" }],
    },
  });

  const [result] = await Appointment.aggregate<{
    items: unknown[];
    total: Array<{ count: number }>;
  }>(pipeline);
  const total = result?.total[0]?.count ?? 0;
  return { items: result?.items ?? [], meta: buildMeta(total, pagination) };
};

const cancel = async (actor: AuthContext, id: string, reason?: string) => {
  const appointment = await Appointment.findById(id);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (String(appointment.patient) !== String(actor.userId)) {
    throw AppError.forbidden("Only the patient who booked can cancel this appointment.");
  }
  if (appointment.status !== "Pending" && appointment.status !== "Confirmed") {
    throw AppError.conflict("APPOINTMENT_NOT_CANCELLABLE", "This appointment can no longer be cancelled.");
  }

  appointment.status = "Cancelled";
  appointment.cancelledBy = actor.userId;
  appointment.cancelledAt = new Date();
  appointment.cancelReason = reason ?? "";

  // Payment lifecycle on cancellation: a verified payment is marked refunded;
  // any unfinished gateway sessions are cancelled so they can no longer be paid.
  const paidPayment = await Payment.findOne({ appointment: appointment._id, status: "Paid" });
  if (paidPayment) {
    paidPayment.status = "Refunded";
    paidPayment.failureReason = "Appointment cancelled by patient";
    await paidPayment.save();
    appointment.paymentStatus = "Refunded";
  } else if (appointment.paymentStatus === "Paid") {
    appointment.paymentStatus = "Refunded";
  } else {
    const cancelledSessions = await Payment.updateMany(
      { appointment: appointment._id, status: "Initiated" },
      { $set: { status: "Cancelled", failureReason: "Appointment cancelled by patient" } },
    );
    if (cancelledSessions.modifiedCount > 0) {
      appointment.paymentStatus = "Cancelled";
    }
  }

  await appointment.save();
  await SlotService.release(appointment.slot);
  await notify(
    appointment.operator,
    "APPOINTMENT_CANCELLED",
    "Appointment cancelled",
    `An appointment on ${appointment.date.toISOString().slice(0, 10)} was cancelled.`,
    { appointmentId: id },
  );
  return appointment;
};

const markAttendance = async (actor: AuthContext, id: string, attended: boolean) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const appointment = await Appointment.findById(id);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (String(appointment.operator) !== String(operator._id)) {
    throw AppError.forbidden("This appointment is not in your queue.");
  }
  appointment.attended = attended;
  await appointment.save();
  return appointment;
};

const TRANSITIONS: Record<string, string[]> = {
  Pending: ["Confirmed", "Rejected", "InProgress", "Cancelled"],
  Confirmed: ["InProgress", "Cancelled", "NoShow"],
  InProgress: ["Completed"],
  Completed: [],
  Cancelled: [],
  Rejected: [],
  NoShow: [],
};

const updateStatus = async (
  actor: AuthContext,
  id: string,
  status: "Confirmed" | "Rejected" | "InProgress" | "Completed" | "NoShow",
) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const appointment = await Appointment.findById(id);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (String(appointment.operator) !== String(operator._id)) {
    throw AppError.forbidden("This appointment is not in your queue.");
  }
  if (!TRANSITIONS[appointment.status]?.includes(status)) {
    throw AppError.conflict(
      "INVALID_TRANSITION",
      `Cannot move an appointment from ${appointment.status} to ${status}.`,
    );
  }
  appointment.status = status;
  if (status === "Confirmed") appointment.confirmedAt = new Date();
  if (status === "Completed") appointment.completedAt = new Date();
  if (status === "Rejected") {
    appointment.cancelledBy = actor.userId;
    appointment.cancelledAt = new Date();
    await SlotService.release(appointment.slot);
  }
  await appointment.save();
  await notify(
    appointment.patient,
    "QUEUE_UPDATED",
    "Appointment status updated",
    `Your appointment is now ${status}.`,
    { appointmentId: id },
  );
  return appointment;
};

/** Called only by the payment service after server-side gateway verification. */
const confirmAfterPayment = async (
  appointmentId: Types.ObjectId | string,
  paymentMeta?: { transactionId?: string; paidAt?: Date },
) => {
  const paidAt = paymentMeta?.paidAt ?? new Date();
  const transactionId = paymentMeta?.transactionId ?? "";

  const appointment = await Appointment.findOneAndUpdate(
    { _id: appointmentId, paymentStatus: { $ne: "Paid" } },
    {
      $set: {
        paymentStatus: "Paid",
        status: "Confirmed",
        confirmedAt: paidAt,
        paidAt,
        ...(transactionId ? { transactionId } : {}),
      },
    },
    { returnDocument: "after" },
  );

  if (!appointment) {
    const existing = await Appointment.findById(appointmentId);
    if (!existing) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
    return existing;
  }

  await notify(
    appointment.patient,
    "PAYMENT_RECEIVED",
    "Payment confirmed",
    "Your payment has been verified and your appointment is confirmed.",
    { appointmentId: String(appointment._id), transactionId },
  );
  return appointment;
};

/**
 * Failed or cancelled payment callback:
 * - Does NOT confirm the appointment.
 * - Does NOT cancel the appointment or delete payment history.
 * - Keeps the appointment Pending so the patient can retry payment.
 */
const recordPaymentFailure = async (
  appointmentId: Types.ObjectId | string,
  outcome: "Failed" | "Cancelled",
  reason: string,
) => {
  const appointment = await Appointment.findOneAndUpdate(
    {
      _id: appointmentId,
      paymentStatus: { $ne: "Paid" },
      status: { $nin: ["Confirmed", "InProgress", "Completed", "Cancelled", "Rejected", "NoShow"] },
    },
    { $set: { paymentStatus: outcome } },
    { returnDocument: "after" },
  );

  if (!appointment) {
    const existing = await Appointment.findById(appointmentId);
    if (!existing) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
    return existing;
  }

  await notify(
    appointment.patient,
    "QUEUE_UPDATED",
    outcome === "Cancelled" ? "Payment cancelled" : "Payment failed",
    `${reason}. Your appointment is still pending payment and you can retry.`,
    { appointmentId: String(appointment._id) },
  );
  return appointment;
};

/** Legacy helper kept for compatibility — delegates to `recordPaymentFailure` so retries remain possible. */
const cancelAfterPaymentFailure = async (appointmentId: Types.ObjectId | string, reason: string) =>
  recordPaymentFailure(appointmentId, "Failed", reason);

export const AppointmentService = {
  create,
  getById,
  listAllAdmin,
  listMine,
  mySummary,
  operatorQueue,
  listOperatorPatients,
  cancel,
  reschedule,
  getReceipt,
  markAttendance,
  updateStatus,
  confirmAfterPayment,
  recordPaymentFailure,
  cancelAfterPaymentFailure,
};
