import { z } from "zod";

export const wishlistQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export type WishlistQueryInput = z.infer<typeof wishlistQuerySchema>;
