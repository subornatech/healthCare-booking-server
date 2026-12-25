import type { PipelineStage, QueryFilter, Types } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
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
  AppointmentQueryInput,
  CreateAppointmentInput,
  OperatorPatientsQueryInput,
  QueueQueryInput,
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

  const host = await Operator.findById(slot.operator).select("isActive").lean();
  if (host && host.isActive === false) {
    throw AppError.conflict("OPERATOR_SUSPENDED", "This specialist is not accepting appointments right now.");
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
    .populate("operator", "name specialization operatorType city profileImage clinicName")
    .populate("slot", "startTime endTime mode status")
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
  if (query.from || query.to) {
    filter.date = {
      ...(query.from ? { $gte: dayStart(query.from) } : {}),
      ...(query.to ? { $lte: dayStart(query.to) } : {}),
    };
  }

  const [items, total] = await Promise.all([
    Appointment.find(filter)
      .populate("operator", "name specialization operatorType city profileImage clinicName")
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
  appointment.cancelledAt = new Date();
  appointment.cancelReason = reason ?? "";

  // Payment lifecycle on cancellation: a verified payment is marked refunded;
  // an unfinished gateway session is cancelled so it can no longer be paid.
  const payment = await Payment.findOne({ appointment: appointment._id });
  if (payment) {
    if (payment.status === "Paid") {
      payment.status = "Refunded";
      payment.failureReason = "Appointment cancelled by patient";
      await payment.save();
      appointment.paymentStatus = "Refunded";
    } else if (payment.status === "Initiated") {
      payment.status = "Cancelled";
      payment.failureReason = "Appointment cancelled by patient";
      await payment.save();
      appointment.paymentStatus = "Cancelled";
    }
  } else if (appointment.paymentStatus === "Paid") {
    appointment.paymentStatus = "Refunded";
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
  listOperatorPatients,
  cancel,
  markAttendance,
  updateStatus,
  confirmAfterPayment,
  cancelAfterPaymentFailure,
};
