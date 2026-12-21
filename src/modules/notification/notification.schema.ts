import { z } from "zod";

export const notificationQuerySchema = z
  .object({
    unreadOnly: z.coerce.boolean().optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

/** Internal creation payload — routes never accept one from a client. */
export const createNotificationSchema = z
  .object({
    recipient: z.string().regex(/^[0-9a-fA-F]{24}$/),
    type: z.enum([
      "APPOINTMENT_CREATED", "APPOINTMENT_CONFIRMED", "APPOINTMENT_CANCELLED",
      "QUEUE_UPDATED", "PAYMENT_RECEIVED", "VERIFICATION_APPROVED",
      "VERIFICATION_REJECTED", "PRESCRIPTION_ISSUED", "NOTE_ADDED", "SYSTEM",
    ]),
    title: z.string().min(1).max(120),
    message: z.string().min(1).max(500),
    data: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type NotificationQueryInput = z.infer<typeof notificationQuerySchema>;
export type CreateNotificationInput = z.infer<typeof createNotificationSchema>;
