import { z } from "zod";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const initiatePaymentSchema = z
  .object({
    appointmentId: z
      .string({
        error: (issue) =>
          issue.input === undefined
            ? "appointmentId is required."
            : "appointmentId must be a string.",
      })
      .min(1, "appointmentId is required.")
      .regex(OBJECT_ID_REGEX, "appointmentId must be a valid 24-character MongoDB ObjectId."),
  })
  .strict();

/**
 * Gateway callbacks carry many fields. We accept a superset but ONLY use
 * `tran_id` / `val_id` as lookup keys — the authoritative status is always
 * re-fetched server-to-server from SSLCommerz.
 */
export const paymentCallbackSchema = z
  .object({
    tran_id: z.string().min(1),
    val_id: z.string().min(1).optional(),
    amount: z.coerce.number().optional(),
    currency: z.string().optional(),
  })
  .passthrough();

export const paymentQuerySchema = z
  .object({
    status: z.enum(["Initiated", "Paid", "Failed", "Cancelled", "Refunded"]).optional(),
    /** Gateway/provider id (e.g. sslcommerz). `provider` is accepted as an alias. */
    gateway: z.string().trim().max(40).optional(),
    provider: z.string().trim().max(40).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: "from cannot be after to",
    path: ["from"],
  });

export type PaymentCallbackInput = z.infer<typeof paymentCallbackSchema>;
export type PaymentQueryInput = z.infer<typeof paymentQuerySchema>;
