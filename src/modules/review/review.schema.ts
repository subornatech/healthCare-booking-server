import { z } from "zod";

export const createReviewSchema = z
  .object({
    appointmentId: z.string().regex(/^[0-9a-fA-F]{24}$/),
    rating: z.number().int().min(1).max(5),
    comment: z.string().max(1000).optional(),
  })
  .strict();

export const reviewQuerySchema = z
  .object({
    operatorId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const featuredReviewQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(12).optional(),
  })
  .strict();

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type ReviewQueryInput = z.infer<typeof reviewQuerySchema>;
export type FeaturedReviewQueryInput = z.infer<typeof featuredReviewQuerySchema>;
