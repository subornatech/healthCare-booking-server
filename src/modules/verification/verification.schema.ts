import { z } from "zod";

export const submitVerificationSchema = z
  .object({
    registrationNumber: z.string().min(3).max(80),
    documents: z.array(z.string().url()).min(1).max(10),
  })
  .strict();

export const reviewVerificationSchema = z
  .object({
    decision: z.enum(["Approved", "Rejected"]),
    reason: z.string().max(500).optional(),
  })
  .strict()
  .refine((v) => v.decision !== "Rejected" || (v.reason?.length ?? 0) > 0, {
    message: "A reason is required when rejecting a verification request",
    path: ["reason"],
  });

export const verificationQuerySchema = z
  .object({
    status: z.enum(["Pending", "Approved", "Rejected"]).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export type SubmitVerificationInput = z.infer<typeof submitVerificationSchema>;
export type ReviewVerificationInput = z.infer<typeof reviewVerificationSchema>;
export type VerificationQueryInput = z.infer<typeof verificationQuerySchema>;
