import { z } from "zod";
import { initiatePaymentSchema } from "./payment.schema.js";

const initiatePayment = z.object({
  body: initiatePaymentSchema,
});

export const PaymentValidation = {
  initiatePayment,
} as const;

export type InitiatePaymentInput = z.infer<typeof initiatePaymentSchema>;
