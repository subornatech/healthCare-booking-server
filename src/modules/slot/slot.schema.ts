import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm");

const slotFields = {
  date: z.coerce.date(),
  startTime: time,
  endTime: time,
  consultationFee: z.number().min(0),
  mode: z.enum(["In-Person", "Online"]),
};

export const createSlotSchema = z
  .object(slotFields)
  .strict()
  .refine((v) => v.endTime > v.startTime, { message: "End time must be after start time", path: ["endTime"] });

export const updateSlotSchema = z
  .object({
    date: slotFields.date.optional(),
    startTime: time.optional(),
    endTime: time.optional(),
    consultationFee: slotFields.consultationFee.optional(),
    mode: slotFields.mode.optional(),
  })
  .strict();

export const slotQuerySchema = z
  .object({
    date: z.coerce.date().optional(),
    operator: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
    mode: z.enum(["In-Person", "Online"]).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export type CreateSlotInput = z.infer<typeof createSlotSchema>;
export type UpdateSlotInput = z.infer<typeof updateSlotSchema>;
export type SlotQueryInput = z.infer<typeof slotQuerySchema>;
