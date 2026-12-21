import { z } from "zod";

export const createNoteSchema = z
  .object({
    title: z.string().min(1).max(150),
    content: z.string().max(8000).optional(),
    documentUrl: z.string().url().optional(),
  })
  .strict();

export type CreateNoteInput = z.infer<typeof createNoteSchema>;
