import { z } from "zod";

export const adminDoctorsQuerySchema = z
  .object({
    status: z.enum(["Pending", "Approved", "Rejected", "Suspended", "all"]).optional(),
    operatorType: z.enum(["Doctor", "Clinic"]).optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const pendingDoctorsQuerySchema = z
  .object({
    operatorType: z.enum(["Doctor", "Clinic"]).optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const verifyDoctorSchema = z
  .object({
    decision: z.enum(["Approved", "Rejected", "Pending"]),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((v) => v.decision !== "Rejected" || (v.reason?.length ?? 0) > 0, {
    message: "A reason is required when rejecting an application",
    path: ["reason"],
  });

export const setDoctorStatusSchema = z.object({ isActive: z.boolean() }).strict();

export const adminSetRoleSchema = z
  .object({ role: z.enum(["USER", "OPERATOR", "ADMIN"]) })
  .strict();

export const auditLogQuerySchema = z
  .object({
    action: z
      .enum([
        "VERIFICATION_APPROVED",
        "VERIFICATION_REJECTED",
        "VERIFICATION_RESET",
        "OPERATOR_SUSPENDED",
        "OPERATOR_REACTIVATED",
        "USER_ROLE_CHANGED",
      ])
      .optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const adminAppointmentsQuerySchema = z
  .object({
    status: z.enum(["Pending", "Confirmed", "InProgress", "Completed", "Cancelled"]).optional(),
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

export type AdminDoctorsQueryInput = z.infer<typeof adminDoctorsQuerySchema>;
export type PendingDoctorsQueryInput = z.infer<typeof pendingDoctorsQuerySchema>;
export type VerifyDoctorInput = z.infer<typeof verifyDoctorSchema>;
export type SetDoctorStatusInput = z.infer<typeof setDoctorStatusSchema>;
export type AdminSetRoleInput = z.infer<typeof adminSetRoleSchema>;
export type AuditLogQueryInput = z.infer<typeof auditLogQuerySchema>;
export type AdminAppointmentsQueryInput = z.infer<typeof adminAppointmentsQuerySchema>;
