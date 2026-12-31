import { z } from "zod";

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid identifier.");

export const medicineSchema = z
  .object({
    name: z.string().trim().min(1, "Medicine name is required.").max(120),
    strength: z.string().trim().max(80).optional(),
    dosage: z.string().trim().min(1, "Dosage is required.").max(80),
    frequency: z.string().trim().min(1, "Frequency is required.").max(80),
    duration: z.string().trim().min(1, "Duration is required.").max(80),
    route: z.string().trim().max(80).optional(),
    instructions: z.string().trim().max(300).optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

export const issuePrescriptionSchema = z
  .object({
    medicines: z
      .array(medicineSchema)
      .min(1, "Add at least one medicine.")
      .max(30, "Maximum 30 medicines per prescription."),
    diagnosis: z.string().trim().max(1000).optional(),
    symptoms: z.array(z.string().trim().min(1).max(120)).max(25).optional(),
    advice: z.string().trim().max(2000).optional(),
    doctorNotes: z.string().trim().max(2000).optional(),
    followUpDate: z.coerce.date().optional(),
    documentUrl: z.string().url("Enter a valid URL.").optional(),
  })
  .strict();

export const createPrescriptionSchema = issuePrescriptionSchema.extend({
  appointmentId: objectIdSchema,
});

export const prescriptionIdParamSchema = z.object({ id: objectIdSchema }).strict();

export const prescriptionAppointmentParamSchema = z
  .object({ appointmentId: objectIdSchema })
  .strict();

export const prescriptionListQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    from: z.string().trim().optional(),
    to: z.string().trim().optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const updatePrescriptionSchema = z
  .object({
    diagnosis: z.string().trim().max(1000).optional(),
    symptoms: z.array(z.string().trim().min(1).max(120)).max(25).optional(),
    medicines: z
      .array(medicineSchema)
      .min(1, "Add at least one medicine.")
      .max(30, "Maximum 30 medicines per prescription.")
      .optional(),
    advice: z.string().trim().max(2000).optional(),
    doctorNotes: z.string().trim().max(2000).optional(),
    followUpDate: z.union([z.coerce.date(), z.null()]).optional(),
    amendmentReason: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.diagnosis !== undefined ||
      value.symptoms !== undefined ||
      value.medicines !== undefined ||
      value.advice !== undefined ||
      value.doctorNotes !== undefined ||
      value.followUpDate !== undefined,
    { message: "Provide at least one clinical field to update." },
  );

export type IssuePrescriptionInput = z.infer<typeof issuePrescriptionSchema>;
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;
export type UpdatePrescriptionInput = z.infer<typeof updatePrescriptionSchema>;
export type PrescriptionListQueryInput = z.infer<typeof prescriptionListQuerySchema>;
