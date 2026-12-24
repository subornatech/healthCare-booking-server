import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { Appointment } from "../appointment/appointment.model.js";
import { NotificationService } from "../notification/notification.service.js";
import { OperatorService } from "../operator/operator.service.js";
import { ConsultationNote } from "./consultation-note.model.js";
import type { CreateNoteInput } from "./consultation-note.schema.js";

const create = async (actor: AuthContext, appointmentId: string, payload: CreateNoteInput) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (String(appointment.operator) !== String(operator._id)) {
    throw AppError.forbidden("This appointment is not in your queue.");
  }
  if (await ConsultationNote.exists({ appointment: appointment._id })) {
    throw AppError.conflict("NOTE_EXISTS", "A consultation note already exists for this appointment.");
  }

  const note = await ConsultationNote.create({
    appointment: appointment._id,
    operator: operator._id,
    patient: appointment.patient,
    ...payload,
    content: payload.content ?? "",
    documentUrl: payload.documentUrl ?? "",
  });
  try {
    await NotificationService.create({
      recipient: String(appointment.patient),
      type: "NOTE_ADDED",
      title: "Consultation note available",
      message: "A downloadable consultation note has been added to your appointment.",
      data: { noteId: String(note._id) },
    });
  } catch {
    // Non-critical side effect.
  }
  return note;
};

const getForAppointment = async (actor: AuthContext, appointmentId: string) => {
  const note = await ConsultationNote.findOne({ appointment: appointmentId }).lean();
  if (!note) throw AppError.notFound("Consultation note not found.", "NOTE_NOT_FOUND");
  const operator = await OperatorService.resolveForUser(actor.userId);
  const isPatient = String(note.patient) === String(actor.userId);
  const isOperator = !!operator && String(note.operator) === String(operator._id);
  if (!isPatient && !isOperator && actor.role !== "ADMIN") {
    throw AppError.forbidden("You cannot view this consultation note.");
  }
  return note;
};

export const ConsultationNoteService = { create, getForAppointment };
