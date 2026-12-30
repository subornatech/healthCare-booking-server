import { z } from "zod";
import { PASSWORD_POLICY_MESSAGE, isStrongEnough } from "../../shared/password.js";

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
        "OPERATOR_CREATED",
        "OPERATOR_UPDATED",
        "OPERATOR_DELETED",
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

/* ── Admin-managed operator accounts ────────────────────────────────── */

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const objectId = z.string().regex(OBJECT_ID, "Invalid identifier");

export const adminOperatorsQuerySchema = z
  .object({
    operatorType: z.enum(["Doctor", "Clinic"]).optional(),
    status: z.enum(["active", "inactive"]).optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

/** Fields shared by the create and update payloads. */
const operatorProfileShape = {
  name: z.string().min(2).max(100),
  phone: z.string().min(6).max(30),
  profileImage: z.string().url().optional(),
  bio: z.string().max(2000).optional(),
  address: z.string().max(300).optional(),
  city: z.string().min(2).max(100),
  country: z.string().min(2).max(100).default("Bangladesh"),
  department: objectId.optional(),
  specialization: z.string().max(120).optional(),
  qualification: z.string().max(200).optional(),
  experience: z.number().int().min(0).max(80).optional(),
  consultationFee: z.number().min(0).optional(),
  clinicName: z.string().max(150).optional(),
  services: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  modes: z.array(z.enum(["In-Person", "Online"])).min(1).optional(),
  openHours: z.string().max(50).optional(),
  closeHours: z.string().max(50).optional(),
};

type OperatorTypeShape = { operatorType: "Doctor" | "Clinic"; specialization?: string; experience?: number; consultationFee?: number; clinicName?: string };

function refineOperatorType(value: OperatorTypeShape, ctx: z.RefinementCtx) {
  if (value.operatorType === "Doctor") {
    if (!value.specialization) {
      ctx.addIssue({ code: "custom", path: ["specialization"], message: "Specialization is required for a doctor" });
    }
    if (value.experience === undefined) {
      ctx.addIssue({ code: "custom", path: ["experience"], message: "Experience is required for a doctor" });
    }
    if (value.consultationFee === undefined) {
      ctx.addIssue({ code: "custom", path: ["consultationFee"], message: "Consultation fee is required for a doctor" });
    }
  } else if (!value.clinicName) {
    ctx.addIssue({ code: "custom", path: ["clinicName"], message: "Clinic name is required for a clinic" });
  }
}

/**
 * Admin creates an Operator (Doctor or Clinic): auth account + Operator
 * profile in one request. `role`, `isVerified` and `userId` are never
 * accepted from the client — they are assigned server-side.
 */
export const adminCreateOperatorSchema = z
  .object({
    ...operatorProfileShape,
    operatorType: z.enum(["Doctor", "Clinic"]),
    email: z.email().toLowerCase(),
    /** Optional temporary password; omitted → the server generates one. */
    password: z
      .string()
      .min(6)
      .max(128)
      .refine((value) => isStrongEnough(value), { message: PASSWORD_POLICY_MESSAGE })
      .optional(),
  })
  .strict()
  .superRefine(refineOperatorType);

/** Editable Operator profile fields (operatorType is immutable). */
export const adminUpdateOperatorSchema = z
  .object({
    name: operatorProfileShape.name.optional(),
    phone: operatorProfileShape.phone.optional(),
    profileImage: operatorProfileShape.profileImage,
    bio: operatorProfileShape.bio,
    address: operatorProfileShape.address,
    city: z.string().min(2).max(100).optional(),
    country: z.string().min(2).max(100).optional(),
    department: operatorProfileShape.department,
    specialization: operatorProfileShape.specialization,
    qualification: operatorProfileShape.qualification,
    experience: operatorProfileShape.experience,
    consultationFee: operatorProfileShape.consultationFee,
    clinicName: operatorProfileShape.clinicName,
    services: operatorProfileShape.services,
    modes: operatorProfileShape.modes,
    openHours: operatorProfileShape.openHours,
    closeHours: operatorProfileShape.closeHours,
  })
  .strict();

export type AdminOperatorsQueryInput = z.infer<typeof adminOperatorsQuerySchema>;
export type AdminCreateOperatorInput = z.infer<typeof adminCreateOperatorSchema>;
export type AdminUpdateOperatorInput = z.infer<typeof adminUpdateOperatorSchema>;
