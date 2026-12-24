import type { Types, QueryFilter } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import type { NotificationType } from "../notification/notification.interface.js";
import { NotificationService } from "../notification/notification.service.js";
import { Operator } from "../operator/operator.model.js";
import { OperatorService } from "../operator/operator.service.js";
import { Slot } from "../slot/slot.model.js";
import { SlotService, dayStart } from "../slot/slot.service.js";
import type { IAppointment } from "./appointment.interface.js";
import { Appointment } from "./appointment.model.js";
import type { AppointmentQueryInput, CreateAppointmentInput, QueueQueryInput } from "./appointment.schema.js";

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

  const claimed = await SlotService.claim(slot._id);
  if (!claimed) throw AppError.conflict("SLOT_CONFLICT", "That slot has already been booked.");

  try {
    const appointment = await Appointment.create({
      patient: actor.userId,
      operator: slot.operator,
      slot: slot._id,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      consultationFee: slot.consultationFee,
      mode: slot.mode,
      symptoms: payload.symptoms ?? "",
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
    .populate("operator", "name specialization operatorType city profileImage")
    .lean();
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");

  const isOwner = String(appointment.patient._id ?? appointment.patient) === String(actor.userId);
  const operator = await OperatorService.resolveForUser(actor.userId);
  const isAssigned = !!operator && String(appointment.operator._id ?? appointment.operator) === String(operator._id);
  if (!isOwner && !isAssigned && actor.role !== "ADMIN") {
    throw AppError.forbidden("You cannot view this appointment.");
  }
  return appointment;
};

const listMine = async (actor: AuthContext, query: AppointmentQueryInput) => {
  const pagination = parsePagination(query);
  const filter: AppointmentFilter = { patient: actor.userId };
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Appointment.find(filter)
      .populate("operator", "name specialization operatorType city profileImage")
      .sort({ date: -1, startTime: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Appointment.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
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
    .populate("slot", "startTime endTime mode")
    .sort({ startTime: 1, _id: 1 })
    .lean();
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
  appointment.cancelledAt = new Date();
  appointment.cancelReason = reason ?? "";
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
  Pending: ["InProgress"],
  Confirmed: ["InProgress"],
  InProgress: ["Completed"],
  Completed: [],
  Cancelled: [],
};

const updateStatus = async (actor: AuthContext, id: string, status: "InProgress" | "Completed") => {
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

/** Called only by the payment service after gateway verification. */
const confirmAfterPayment = async (appointmentId: Types.ObjectId | string) => {
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (appointment.paymentStatus === "Paid" && appointment.status === "Confirmed") return appointment;

  appointment.paymentStatus = "Paid";
  appointment.status = "Confirmed";
  await appointment.save();
  await notify(
    appointment.patient,
    "PAYMENT_RECEIVED",
    "Payment confirmed",
    "Your appointment is confirmed.",
    { appointmentId: String(appointment._id) },
  );
  return appointment;
};

/** Failed / cancelled callbacks release the slot so it can be booked again. */
const cancelAfterPaymentFailure = async (appointmentId: Types.ObjectId | string, reason: string) => {
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (appointment.status === "Cancelled") return appointment;

  appointment.status = "Cancelled";
  appointment.paymentStatus = "Failed";
  appointment.cancelReason = reason;
  appointment.cancelledAt = new Date();
  await appointment.save();
  await SlotService.release(appointment.slot);
  return appointment;
};

export const AppointmentService = {
  create,
  getById,
  listMine,
  operatorQueue,
  cancel,
  markAttendance,
  updateStatus,
  confirmAfterPayment,
  cancelAfterPaymentFailure,
};
