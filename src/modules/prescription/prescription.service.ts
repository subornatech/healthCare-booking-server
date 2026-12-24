import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { Appointment } from "../appointment/appointment.model.js";
import { NotificationService } from "../notification/notification.service.js";
import { OperatorService } from "../operator/operator.service.js";
import { Prescription } from "./prescription.model.js";
import type { IssuePrescriptionInput } from "./prescription.schema.js";

const issue = async (actor: AuthContext, appointmentId: string, payload: IssuePrescriptionInput) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (String(appointment.operator) !== String(operator._id)) {
    throw AppError.forbidden("This appointment is not in your queue.");
  }
  if (!["Confirmed", "InProgress", "Completed"].includes(appointment.status)) {
    throw AppError.conflict("APPOINTMENT_NOT_ACTIVE", "A prescription needs an active appointment.");
  }
  if (await Prescription.exists({ appointment: appointment._id })) {
    throw AppError.conflict("PRESCRIPTION_EXISTS", "A prescription has already been issued.");
  }

  const prescription = await Prescription.create({
    appointment: appointment._id,
    operator: operator._id,
    patient: appointment.patient,
    ...payload,
    diagnosis: payload.diagnosis ?? "",
    advice: payload.advice ?? "",
    documentUrl: payload.documentUrl ?? "",
  });
  try {
    await NotificationService.create({
      recipient: String(appointment.patient),
      type: "PRESCRIPTION_ISSUED",
      title: "Prescription issued",
      message: "Your doctor has issued a prescription for your consultation.",
      data: { prescriptionId: String(prescription._id) },
    });
  } catch {
    // Non-critical side effect.
  }
  return prescription;
};

const getForAppointment = async (actor: AuthContext, appointmentId: string) => {
  const prescription = await Prescription.findOne({ appointment: appointmentId }).lean();
  if (!prescription) throw AppError.notFound("Prescription not found.", "PRESCRIPTION_NOT_FOUND");
  const operator = await OperatorService.resolveForUser(actor.userId);
  const isPatient = String(prescription.patient) === String(actor.userId);
  const isOperator = !!operator && String(prescription.operator) === String(operator._id);
  if (!isPatient && !isOperator && actor.role !== "ADMIN") {
    throw AppError.forbidden("You cannot view this prescription.");
  }
  return prescription;
};

export const PrescriptionService = { issue, getForAppointment };
