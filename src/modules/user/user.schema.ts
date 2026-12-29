import { z } from "zod";

/**
 * `role` is deliberately absent from the profile update schema: a user can
 * never promote themselves. Role changes go through the admin-only endpoint.
 */
export const updateProfileSchema = z
  .object({
    name: z.string().min(2).max(80).optional(),
    bio: z.string().max(1000).optional(),
    phone: z.string().max(30).optional(),
    address: z.string().max(300).optional(),
    image: z.string().url().optional(),
  })
  .strict();

/** Admin/seed-only creation. Login credentials belong to Better Auth. */
export const createUserSchema = z
  .object({
    name: z.string().min(2).max(80),
    email: z.email().toLowerCase(),
    role: z.enum(["USER", "OPERATOR"]),
    emailVerified: z.boolean().optional(),
    image: z.string().url().optional(),
    phone: z.string().max(30).optional(),
    bio: z.string().max(1000).optional(),
  })
  .strict();

export const setRoleSchema = z
  .object({ role: z.enum(["USER", "OPERATOR", "ADMIN"]) })
  .strict();

export const listUsersQuerySchema = z
  .object({
    role: z.enum(["USER", "OPERATOR", "ADMIN"]).optional(),
    search: z.string().trim().max(120).optional(),
    sortBy: z.enum(["createdAt", "name", "email", "role"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type SetRoleInput = z.infer<typeof setRoleSchema>;
export type ListUsersQueryInput = z.infer<typeof listUsersQuerySchema>;
