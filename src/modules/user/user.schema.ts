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

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type SetRoleInput = z.infer<typeof setRoleSchema>;
