import { z } from "zod";

export const initiatePaymentSchema = z
  .object({ appointmentId: z.string().regex(/^[0-9a-fA-F]{24}$/) })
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
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export type PaymentCallbackInput = z.infer<typeof paymentCallbackSchema>;
export type PaymentQueryInput = z.infer<typeof paymentQuerySchema>;
