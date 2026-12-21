import { z } from "zod";

export const createDepartmentSchema = z
  .object({
    name: z.string().min(2).max(80),
    slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
    description: z.string().max(500).optional(),
    icon: z.string().max(50).optional(),
    displayOrder: z.number().int().min(0).optional(),
  })
  .strict();

export const updateDepartmentSchema = createDepartmentSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const setActiveDepartmentSchema = z.object({ isActive: z.boolean() }).strict();

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
