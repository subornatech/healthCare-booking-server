import { z } from "zod";

export const issuePrescriptionSchema = z
  .object({
    medicines: z
      .array(
        z.object({
          name: z.string().min(1).max(120),
          dosage: z.string().min(1).max(80),
          frequency: z.string().min(1).max(80),
          duration: z.string().min(1).max(80),
          notes: z.string().max(300).optional(),
        }),
      )
      .min(1)
      .max(30),
    diagnosis: z.string().max(1000).optional(),
    advice: z.string().max(2000).optional(),
    followUpDate: z.coerce.date().optional(),
    documentUrl: z.string().url().optional(),
  })
  .strict();

export type IssuePrescriptionInput = z.infer<typeof issuePrescriptionSchema>;
