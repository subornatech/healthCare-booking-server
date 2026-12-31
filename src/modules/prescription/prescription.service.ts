import { Types, type QueryFilter } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { Appointment } from "../appointment/appointment.model.js";
import { NotificationService } from "../notification/notification.service.js";
import { Operator } from "../operator/operator.model.js";
import { OperatorService } from "../operator/operator.service.js";
import { User } from "../user/user.model.js";
import type { IPrescription } from "./prescription.interface.js";
import { Prescription } from "./prescription.model.js";
import type {
  IssuePrescriptionInput,
  PrescriptionListQueryInput,
  UpdatePrescriptionInput,
} from "./prescription.schema.js";

type PrescriptionFilter = QueryFilter<IPrescription>;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildDateFilter(from?: string, to?: string) {
  const range: Record<string, Date> = {};
  if (from) {
    const start = new Date(from);
    if (!Number.isNaN(start.getTime())) {
      start.setUTCHours(0, 0, 0, 0);
      range.$gte = start;
    }
  }
  if (to) {
    const end = new Date(to);
    if (!Number.isNaN(end.getTime())) {
      end.setUTCHours(23, 59, 59, 999);
      range.$lte = end;
    }
  }
  return Object.keys(range).length > 0 ? range : undefined;
}

const POPULATE_PRESCRIPTION = [
  { path: "patient", select: "name email image" },
  {
    path: "operator",
    select:
      "name operatorType specialization clinicName degrees registrationNumber profileImage",
  },
  { path: "appointment", select: "date startTime endTime mode status symptoms" },
  { path: "revisionHistory.updatedBy", select: "name email" },
];

const issue = async (
  actor: AuthContext,
  appointmentId: string,
  payload: IssuePrescriptionInput,
) => {
  if (actor.role !== "OPERATOR") {
    throw AppError.forbidden("Only authorized doctors can issue prescriptions.");
  }

  const operator = await OperatorService.requireForUser(actor.userId);
  if (operator.operatorType === "Clinic") {
    throw AppError.forbidden(
      "Clinics cannot issue prescriptions directly. An authorized doctor must issue the prescription.",
      "DOCTOR_REQUIRED",
    );
  }

  if (!Types.ObjectId.isValid(appointmentId)) {
    throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  }

  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) {
    throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  }
  if (String(appointment.operator) !== String(operator._id)) {
    throw AppError.forbidden("This appointment is not in your queue.");
  }
  if (appointment.status !== "Completed") {
    throw AppError.conflict(
      "APPOINTMENT_NOT_COMPLETED",
      "A prescription can only be issued for a completed appointment.",
    );
  }
  if (await Prescription.exists({ appointment: appointment._id })) {
    throw AppError.conflict(
      "PRESCRIPTION_EXISTS",
      "A prescription has already been issued for this appointment.",
    );
  }

  const medicines = payload.medicines.map((medicine) => ({
    name: medicine.name.trim(),
    strength: medicine.strength?.trim() ?? "",
    dosage: medicine.dosage.trim(),
    frequency: medicine.frequency.trim(),
    duration: medicine.duration.trim(),
    route: medicine.route?.trim() ?? "",
    instructions: medicine.instructions?.trim() ?? medicine.notes?.trim() ?? "",
    notes: medicine.notes?.trim() ?? medicine.instructions?.trim() ?? "",
  }));

  let prescription;
  try {
    prescription = await Prescription.create({
      appointment: appointment._id,
      operator: operator._id,
      patient: appointment.patient,
      diagnosis: payload.diagnosis?.trim() ?? "",
      symptoms: (payload.symptoms ?? []).map((item) => item.trim()).filter(Boolean),
      medicines,
      advice: payload.advice?.trim() ?? "",
      doctorNotes: payload.doctorNotes?.trim() ?? "",
      followUpDate: payload.followUpDate ?? null,
      documentUrl: payload.documentUrl?.trim() ?? "",
    });
  } catch (err: unknown) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      throw AppError.conflict(
        "PRESCRIPTION_EXISTS",
        "A prescription has already been issued for this appointment.",
      );
    }
    throw err;
  }

  try {
    await NotificationService.create({
      recipient: String(appointment.patient),
      type: "PRESCRIPTION_ISSUED",
      title: "New prescription available",
      message: `${operator.name} has issued a prescription for your completed consultation.`,
      data: {
        prescriptionId: String(prescription._id),
        appointmentId: String(appointment._id),
      },
    });
  } catch {
    // Non-critical side effect.
  }

  return Prescription.findById(prescription._id).populate(POPULATE_PRESCRIPTION).lean();
};

const getByIdOrAppointment = async (actor: AuthContext, id: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Prescription not found.", "PRESCRIPTION_NOT_FOUND");
  }

  // Support lookup by prescription _id or appointment _id (backward compatible).
  let prescription = await Prescription.findById(id).populate(POPULATE_PRESCRIPTION).lean();
  if (!prescription) {
    prescription = await Prescription.findOne({ appointment: id })
      .populate(POPULATE_PRESCRIPTION)
      .lean();
  }
  if (!prescription) {
    throw AppError.notFound("Prescription not found.", "PRESCRIPTION_NOT_FOUND");
  }

  const operator = await OperatorService.resolveForUser(actor.userId);
  const patientId =
    typeof prescription.patient === "object" && prescription.patient && "_id" in prescription.patient
      ? String(prescription.patient._id)
      : String(prescription.patient);
  const operatorId =
    typeof prescription.operator === "object" &&
    prescription.operator &&
    "_id" in prescription.operator
      ? String(prescription.operator._id)
      : String(prescription.operator);

  const isPatient = patientId === String(actor.userId);
  const isOperator = Boolean(operator && operatorId === String(operator._id));

  if (!isPatient && !isOperator && actor.role !== "ADMIN") {
    throw AppError.forbidden("You cannot view this prescription.");
  }

  return prescription;
};

const listMine = async (actor: AuthContext, query: PrescriptionListQueryInput = {}) => {
  const pagination = parsePagination(query);
  const filter: PrescriptionFilter = { patient: actor.userId };
  const dateRange = buildDateFilter(query.from, query.to);
  if (dateRange) filter.createdAt = dateRange;

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search.trim()), "i");
    const matchingOperators = await Operator.find({
      $or: [{ name: pattern }, { specialization: pattern }],
    })
      .select("_id")
      .lean();
    const operatorIds = matchingOperators.map((op) => op._id);
    filter.$or = [
      { diagnosis: pattern },
      { advice: pattern },
      { "medicines.name": pattern },
      ...(operatorIds.length > 0 ? [{ operator: { $in: operatorIds } }] : []),
    ];
  }

  const [items, total] = await Promise.all([
    Prescription.find(filter)
      .populate(POPULATE_PRESCRIPTION)
      .sort({ createdAt: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Prescription.countDocuments(filter),
  ]);

  return { items, meta: buildMeta(total, pagination) };
};

const listForOperator = async (actor: AuthContext, query: PrescriptionListQueryInput = {}) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const pagination = parsePagination(query);
  const filter: PrescriptionFilter = { operator: operator._id };
  const dateRange = buildDateFilter(query.from, query.to);
  if (dateRange) filter.createdAt = dateRange;

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search.trim()), "i");
    const matchingUsers = await User.find({
      $or: [{ name: pattern }, { email: pattern }],
    })
      .select("_id")
      .lean();
    const patientIds = matchingUsers.map((user) => user._id);
    filter.$or = [
      { diagnosis: pattern },
      { "medicines.name": pattern },
      ...(patientIds.length > 0 ? [{ patient: { $in: patientIds } }] : []),
    ];
  }

  const [items, total] = await Promise.all([
    Prescription.find(filter)
      .populate(POPULATE_PRESCRIPTION)
      .sort({ createdAt: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Prescription.countDocuments(filter),
  ]);

  return { items, meta: buildMeta(total, pagination) };
};

const adminList = async (query: PrescriptionListQueryInput = {}) => {
  const pagination = parsePagination(query);
  const filter: PrescriptionFilter = {};
  const dateRange = buildDateFilter(query.from, query.to);
  if (dateRange) filter.createdAt = dateRange;

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search.trim()), "i");
    const [matchingUsers, matchingOperators] = await Promise.all([
      User.find({ $or: [{ name: pattern }, { email: pattern }] })
        .select("_id")
        .lean(),
      Operator.find({ $or: [{ name: pattern }, { specialization: pattern }] })
        .select("_id")
        .lean(),
    ]);
    const patientIds = matchingUsers.map((user) => user._id);
    const operatorIds = matchingOperators.map((op) => op._id);
    filter.$or = [
      { diagnosis: pattern },
      { "medicines.name": pattern },
      ...(patientIds.length > 0 ? [{ patient: { $in: patientIds } }] : []),
      ...(operatorIds.length > 0 ? [{ operator: { $in: operatorIds } }] : []),
    ];
  }

  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  const [items, total, totalAll, todayCount] = await Promise.all([
    Prescription.find(filter)
      .populate(POPULATE_PRESCRIPTION)
      .sort({ createdAt: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Prescription.countDocuments(filter),
    Prescription.countDocuments({}),
    Prescription.countDocuments({ createdAt: { $gte: startOfToday } }),
  ]);

  return {
    items,
    summary: { totalAll, todayCount },
    meta: buildMeta(total, pagination),
  };
};

const update = async (
  actor: AuthContext,
  prescriptionId: string,
  payload: UpdatePrescriptionInput,
) => {
  if (actor.role !== "OPERATOR") {
    throw AppError.forbidden("Only the prescribing doctor can update a prescription.");
  }

  const operator = await OperatorService.requireForUser(actor.userId);
  if (operator.operatorType === "Clinic") {
    throw AppError.forbidden(
      "Clinics cannot modify prescriptions directly. An authorized doctor must update the prescription.",
      "DOCTOR_REQUIRED",
    );
  }

  if (!Types.ObjectId.isValid(prescriptionId)) {
    throw AppError.notFound("Prescription not found.", "PRESCRIPTION_NOT_FOUND");
  }

  const prescription = await Prescription.findById(prescriptionId);
  if (!prescription) {
    throw AppError.notFound("Prescription not found.", "PRESCRIPTION_NOT_FOUND");
  }
  if (String(prescription.operator) !== String(operator._id)) {
    throw AppError.forbidden("You can only update prescriptions for your own consultations.");
  }

  const changedFields: string[] = [];

  if (payload.diagnosis !== undefined) {
    prescription.diagnosis = payload.diagnosis.trim();
    changedFields.push("diagnosis");
  }
  if (payload.symptoms !== undefined) {
    prescription.symptoms = payload.symptoms.map((item) => item.trim()).filter(Boolean);
    changedFields.push("symptoms");
  }
  if (payload.medicines !== undefined) {
    prescription.medicines = payload.medicines.map((medicine) => ({
      name: medicine.name.trim(),
      strength: medicine.strength?.trim() ?? "",
      dosage: medicine.dosage.trim(),
      frequency: medicine.frequency.trim(),
      duration: medicine.duration.trim(),
      route: medicine.route?.trim() ?? "",
      instructions: medicine.instructions?.trim() ?? medicine.notes?.trim() ?? "",
      notes: medicine.notes?.trim() ?? medicine.instructions?.trim() ?? "",
    }));
    changedFields.push("medicines");
  }
  if (payload.advice !== undefined) {
    prescription.advice = payload.advice.trim();
    changedFields.push("advice");
  }
  if (payload.doctorNotes !== undefined) {
    prescription.doctorNotes = payload.doctorNotes.trim();
    changedFields.push("doctor notes");
  }
  if (payload.followUpDate !== undefined) {
    prescription.followUpDate = payload.followUpDate;
    changedFields.push("follow-up date");
  }

  const revisionEntry = {
    updatedBy: actor.userId,
    reason: payload.amendmentReason?.trim() ?? "",
    summary: `Updated ${changedFields.join(", ")}.`,
    updatedAt: new Date(),
  };

  prescription.revisionHistory = [...(prescription.revisionHistory ?? []), revisionEntry];
  await prescription.save();

  try {
    await NotificationService.create({
      recipient: String(prescription.patient),
      type: "PRESCRIPTION_ISSUED",
      title: "Prescription updated",
      message: `${operator.name} has updated your prescription (${changedFields.join(", ")}).`,
      data: {
        prescriptionId: String(prescription._id),
        appointmentId: String(prescription.appointment),
      },
    });
  } catch {
    // Non-critical side effect.
  }

  return Prescription.findById(prescription._id)
    .populate(POPULATE_PRESCRIPTION)
    .populate("revisionHistory.updatedBy", "name email")
    .lean();
};

export const PrescriptionService = {
  issue,
  update,
  getByIdOrAppointment,
  getForAppointment: getByIdOrAppointment,
  listMine,
  listForOperator,
  adminList,
};
