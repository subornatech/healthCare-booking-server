import { z } from "zod";

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

/** No `patient`, `operator`, `status` or `paymentStatus` may enter from a client. */
export const createAppointmentSchema = z
  .object({
    slotId: z.string().regex(OBJECT_ID, "Invalid slot id"),
    symptoms: z.string().max(1000).optional(),
    patientNotes: z.string().trim().max(1000).optional(),
    patientAge: z.coerce.number().int().min(0).max(130).optional(),
    patientGender: z.enum(["Male", "Female", "Other"]).optional(),
  })
  .strict();

export const cancelAppointmentSchema = z.object({ reason: z.string().max(300).optional() }).strict();
export const rescheduleAppointmentSchema = z
  .object({
    slotId: z.string().regex(OBJECT_ID, "Invalid slot id"),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();
export const updateStatusSchema = z
  .object({
    status: z.enum(["Confirmed", "Rejected", "InProgress", "Completed", "NoShow"]),
  })
  .strict();
export const attendanceSchema = z.object({ attended: z.boolean() }).strict();

export const appointmentQuerySchema = z
  .object({
    status: z
      .enum(["Pending", "Confirmed", "InProgress", "Completed", "Cancelled", "Rejected", "NoShow"])
      .optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: "from cannot be after to",
    path: ["from"],
  });

export const adminAppointmentListQuerySchema = z
  .object({
    status: z
      .enum(["Pending", "Confirmed", "InProgress", "Completed", "Cancelled", "Rejected", "NoShow"])
      .optional(),
    paymentStatus: z
      .enum(["Unpaid", "Paid", "Failed", "Cancelled", "Refunded"])
      .optional(),
    operator: z.string().regex(OBJECT_ID, "Invalid operator id").optional(),
    branch: z.string().regex(OBJECT_ID, "Invalid branch id").optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: "from cannot be after to",
    path: ["from"],
  });

export const queueQuerySchema = z.object({ date: z.coerce.date().optional() }).strict();

export const operatorPatientsQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;
export type AppointmentQueryInput = z.infer<typeof appointmentQuerySchema>;
export type AdminAppointmentListQueryInput = z.infer<typeof adminAppointmentListQuerySchema>;
export type QueueQueryInput = z.infer<typeof queueQuerySchema>;
export type OperatorPatientsQueryInput = z.infer<typeof operatorPatientsQuerySchema>;
