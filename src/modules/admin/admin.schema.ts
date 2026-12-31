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

/* ── Admin-managed Clinic & Hospital organizations (reuses Operator) ── */

const orgTypeEnum = z
  .enum(["Clinic", "Hospital", "CLINIC", "HOSPITAL"])
  .transform((value): "Clinic" | "Hospital" =>
    value.toUpperCase() === "HOSPITAL" ? "Hospital" : "Clinic",
  );

export const adminOrganizationsQuerySchema = z
  .object({
    organizationType: orgTypeEnum.optional(),
    status: z.enum(["active", "inactive"]).optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const adminCreateOrganizationSchema = z
  .object({
    organizationType: orgTypeEnum,
    name: z.string().trim().min(2, "Organization name must be at least 2 characters").max(150),
    email: z.email("Enter a valid email address").toLowerCase(),
    phone: z.string().trim().min(6, "Phone number is required").max(30),
    address: z.string().trim().max(300).optional(),
    city: z.string().trim().min(2, "City is required").max(100),
    country: z.string().trim().min(2, "Country is required").max(100).default("Bangladesh"),
    description: z.string().trim().max(2000).optional(),
    logo: z.string().trim().url("Enter a valid logo URL").optional().or(z.literal("")),
    openHours: z.string().trim().max(50).optional(),
    closeHours: z.string().trim().max(50).optional(),
    password: z
      .string()
      .min(6)
      .max(128)
      .refine((value) => isStrongEnough(value), { message: PASSWORD_POLICY_MESSAGE })
      .optional(),
  })
  .strict();

export const adminUpdateOrganizationSchema = z
  .object({
    organizationType: orgTypeEnum.optional(),
    name: z.string().trim().min(2).max(150).optional(),
    phone: z.string().trim().min(6).max(30).optional(),
    address: z.string().trim().max(300).optional(),
    city: z.string().trim().min(2).max(100).optional(),
    country: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(2000).optional(),
    logo: z.string().trim().url("Enter a valid logo URL").optional().or(z.literal("")),
    openHours: z.string().trim().max(50).optional(),
    closeHours: z.string().trim().max(50).optional(),
  })
  .strict();

export const organizationIdParamSchema = z.object({ id: objectId }).strict();

export type AdminOrganizationsQueryInput = z.infer<typeof adminOrganizationsQuerySchema>;
export type AdminCreateOrganizationInput = z.infer<typeof adminCreateOrganizationSchema>;
export type AdminUpdateOrganizationInput = z.infer<typeof adminUpdateOrganizationSchema>;
