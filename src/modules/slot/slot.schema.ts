import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm");
const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/);

const slotFields = {
  date: z.coerce.date(),
  startTime: time,
  endTime: time,
  consultationFee: z.number().min(0),
  mode: z.enum(["In-Person", "Online"]),
  branch: objectId.optional(),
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
    branch: slotFields.branch,
  })
  .strict();

export const slotQuerySchema = z
  .object({
    date: z.coerce.date().optional(),
    operator: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
    branch: objectId.optional(),
    mode: z.enum(["In-Person", "Online"]).optional(),
    includeBooked: z
      .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
      .transform((value) => value === true || value === "true" || value === "1")
      .optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const createBulkSlotsSchema = z
  .object({
    date: slotFields.date,
    startTime: time,
    endTime: time,
    durationMinutes: z.coerce
      .number()
      .int()
      .refine((v) => [15, 20, 30, 45, 60].includes(v), {
        message: "Duration must be 15, 20, 30, 45, or 60 minutes",
      }),
    consultationFee: slotFields.consultationFee,
    mode: slotFields.mode,
    branch: slotFields.branch,
  })
  .strict()
  .refine((v) => v.endTime > v.startTime, {
    message: "End time must be after start time",
    path: ["endTime"],
  });

export type CreateSlotInput = z.infer<typeof createSlotSchema>;
export type CreateBulkSlotsInput = z.infer<typeof createBulkSlotsSchema>;
export type UpdateSlotInput = z.infer<typeof updateSlotSchema>;
export type SlotQueryInput = z.infer<typeof slotQuerySchema>;
