import { z } from "zod";

import { REVIEW_STATUSES } from "./review.interface.js";

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid identifier.");

const ratingField = z.number().int().min(1, "Rating must be between 1 and 5.").max(5, "Rating must be between 1 and 5.");

export const reviewCategoriesSchema = z
  .object({
    communication: ratingField.optional(),
    professionalism: ratingField.optional(),
    waitingTime: ratingField.optional(),
    consultationExperience: ratingField.optional(),
  })
  .strict();

export const reviewIdParamSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const operatorIdParamSchema = z
  .object({
    operatorId: objectIdSchema,
  })
  .strict();

export const createReviewSchema = z
  .object({
    appointmentId: objectIdSchema,
    /** Optional hint validated strictly against `appointment.operator` on the server. */
    operatorId: objectIdSchema.optional(),
    rating: ratingField,
    title: z.string().trim().max(120, "Title must be 120 characters or fewer.").optional(),
    comment: z
      .string()
      .trim()
      .min(10, "Please share at least 10 characters of feedback.")
      .max(1000, "Feedback must be 1000 characters or fewer."),
    categories: reviewCategoriesSchema.optional(),
  })
  .strict();

export const updateReviewSchema = z
  .object({
    rating: ratingField.optional(),
    title: z.string().trim().max(120, "Title must be 120 characters or fewer.").optional(),
    comment: z
      .string()
      .trim()
      .min(10, "Please share at least 10 characters of feedback.")
      .max(1000, "Feedback must be 1000 characters or fewer.")
      .optional(),
    categories: reviewCategoriesSchema.optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.rating !== undefined ||
      value.title !== undefined ||
      value.comment !== undefined ||
      value.categories !== undefined,
    { message: "Provide at least one field to update." },
  );

export const reviewQuerySchema = z
  .object({
    operatorId: objectIdSchema.optional(),
    rating: z.coerce.number().int().min(1).max(5).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const operatorReviewQuerySchema = z
  .object({
    rating: z.coerce.number().int().min(1).max(5).optional(),
    sortBy: z.enum(["newest", "highest", "lowest"]).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const myReviewQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const featuredReviewQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(12).optional(),
  })
  .strict();

export const reportReviewSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Please describe why you are reporting this review.")
      .max(500, "Reason must be 500 characters or fewer."),
  })
  .strict();

export const adminReviewQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    rating: z.coerce.number().int().min(1).max(5).optional(),
    operatorId: objectIdSchema.optional(),
    status: z.enum(REVIEW_STATUSES).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const moderateReviewSchema = z
  .object({
    status: z.enum(REVIEW_STATUSES),
    moderationNote: z.string().trim().max(500, "Moderation note must be 500 characters or fewer.").optional(),
  })
  .strict();

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;
export type ReviewQueryInput = z.infer<typeof reviewQuerySchema>;
export type OperatorReviewQueryInput = z.infer<typeof operatorReviewQuerySchema>;
export type MyReviewQueryInput = z.infer<typeof myReviewQuerySchema>;
export type FeaturedReviewQueryInput = z.infer<typeof featuredReviewQuerySchema>;
export type ReportReviewInput = z.infer<typeof reportReviewSchema>;
export type AdminReviewQueryInput = z.infer<typeof adminReviewQuerySchema>;
export type ModerateReviewInput = z.infer<typeof moderateReviewSchema>;
