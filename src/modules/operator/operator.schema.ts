import { z } from "zod";

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const objectId = z.string().regex(OBJECT_ID, "Invalid identifier");

/**
 * Create schema. `userId`, `isVerified`, `verificationStatus`, `rating*`,
 * `isActive` and `createdAt/updatedAt` are intentionally absent — identity is
 * injected from the verified session and moderation state is server-owned.
 */
export const createOperatorSchema = z
  .object({
    operatorType: z.enum(["Doctor", "Clinic"]),
    name: z.string().min(2).max(100),
    email: z.email().toLowerCase(),
    phone: z.string().min(6).max(30),
    profileImage: z.string().url().optional(),
    bio: z.string().max(2000).optional(),
    address: z.string().max(300).optional(),
    city: z.string().min(2).max(100),
    country: z.string().min(2).max(100).default("Bangladesh"),
    department: objectId.optional(),
    branch: objectId.optional(),
    specialization: z.string().max(120).optional(),
    qualification: z.string().max(200).optional(),
    experience: z.number().int().min(0).max(80).optional(),
    consultationFee: z.number().min(0).optional(),
    clinicName: z.string().max(150).optional(),
    services: z.array(z.string().max(120)).max(30).optional(),
    modes: z.array(z.enum(["In-Person", "Online"])).min(1).optional(),
    openHours: z.string().max(50).optional(),
    closeHours: z.string().max(50).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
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
  });

export const updateOperatorSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    phone: z.string().min(6).max(30).optional(),
    profileImage: z.string().url().optional(),
    bio: z.string().max(2000).optional(),
    address: z.string().max(300).optional(),
    city: z.string().min(2).max(100).optional(),
    country: z.string().min(2).max(100).optional(),
    department: objectId.optional(),
    branch: objectId.optional(),
    specialization: z.string().max(120).optional(),
    qualification: z.string().max(200).optional(),
    experience: z.number().int().min(0).max(80).optional(),
    consultationFee: z.number().min(0).optional(),
    clinicName: z.string().max(150).optional(),
    services: z.array(z.string().max(120)).max(30).optional(),
    modes: z.array(z.enum(["In-Person", "Online"])).min(1).optional(),
    openHours: z.string().max(50).optional(),
    closeHours: z.string().max(50).optional(),
  })
  .strict();

/** Challenge 4 — compound filters with server-side pagination and sorting. */
export const searchOperatorsSchema = z
  .object({
    operatorType: z.enum(["Doctor", "Clinic"]).optional(),
    department: objectId.optional(),
    branch: objectId.optional(),
    minFee: z.coerce.number().min(0).optional(),
    maxFee: z.coerce.number().min(0).optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    city: z.string().max(100).optional(),
    search: z.string().max(120).optional(),
    mode: z.enum(["In-Person", "Online"]).optional(),
    sortBy: z.enum(["consultationFee", "ratingAverage", "experience", "name", "createdAt"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict()
  .refine((q) => q.minFee === undefined || q.maxFee === undefined || q.minFee <= q.maxFee, {
    message: "minFee cannot be greater than maxFee",
    path: ["minFee"],
  });

export const verificationQueueSchema = z
  .object({
    status: z.enum(["Pending", "Approved", "Rejected"]).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const setActiveSchema = z.object({ isActive: z.boolean() }).strict();

export type CreateOperatorInput = z.infer<typeof createOperatorSchema>;
export type UpdateOperatorInput = z.infer<typeof updateOperatorSchema>;
export type SearchOperatorsInput = z.infer<typeof searchOperatorsSchema>;
export type VerificationQueueInput = z.infer<typeof verificationQueueSchema>;
