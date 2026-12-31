import { z } from "zod";

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const TIME_24H = /^([01]\d|2[0-3]):[0-5]\d$/;

const objectId = z.string().regex(OBJECT_ID, "Invalid identifier");
const timeString = z.string().regex(TIME_24H, "Use 24-hour HH:mm format");

export const branchIdParamSchema = z.object({ id: objectId }).strict();

export const createBranchSchema = z
  .object({
    parentOperator: objectId,
    name: z.string().trim().min(2, "Branch name must be at least 2 characters").max(150),
    code: z
      .string()
      .trim()
      .min(2, "Branch code must be at least 2 characters")
      .max(40)
      .regex(/^[A-Za-z0-9_-]+$/, "Branch code may only contain letters, numbers, hyphens, and underscores")
      .transform((value) => value.toUpperCase()),
    address: z.string().trim().min(3, "Address is required").max(300),
    city: z.string().trim().min(2, "City is required").max(100),
    country: z.string().trim().min(2, "Country is required").max(100).default("Bangladesh"),
    phone: z.string().trim().min(6, "Phone number is required").max(30),
    email: z.email("Enter a valid email address").toLowerCase(),
    openTime: timeString,
    closeTime: timeString,
    departments: z.array(objectId).max(30).default([]),
    description: z.string().trim().max(2000).optional().default(""),
    status: z.enum(["Active", "Inactive"]).optional().default("Active"),
  })
  .strict()
  .refine((value) => value.closeTime > value.openTime, {
    message: "Closing time must be after opening time",
    path: ["closeTime"],
  });

export const updateBranchSchema = z
  .object({
    parentOperator: objectId.optional(),
    name: z.string().trim().min(2).max(150).optional(),
    code: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[A-Za-z0-9_-]+$/, "Branch code may only contain letters, numbers, hyphens, and underscores")
      .transform((value) => value.toUpperCase())
      .optional(),
    address: z.string().trim().min(3).max(300).optional(),
    city: z.string().trim().min(2).max(100).optional(),
    country: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().min(6).max(30).optional(),
    email: z.email("Enter a valid email address").toLowerCase().optional(),
    openTime: timeString.optional(),
    closeTime: timeString.optional(),
    departments: z.array(objectId).max(30).optional(),
    description: z.string().trim().max(2000).optional(),
    status: z.enum(["Active", "Inactive"]).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.openTime === undefined ||
      value.closeTime === undefined ||
      value.closeTime > value.openTime,
    {
      message: "Closing time must be after opening time",
      path: ["closeTime"],
    },
  );

export const updateBranchStatusSchema = z
  .object({
    status: z.enum(["Active", "Inactive"]),
  })
  .strict();

export const branchQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    city: z.string().trim().max(100).optional(),
    status: z.enum(["Active", "Inactive"]).optional(),
    parentOperator: objectId.optional(),
    department: objectId.optional(),
    sortBy: z.enum(["name", "code", "city", "status", "createdAt"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;
export type UpdateBranchStatusInput = z.infer<typeof updateBranchStatusSchema>;
export type BranchQueryInput = z.infer<typeof branchQuerySchema>;
