import { z } from "zod";

export const createTicketSchema = z
  .object({
    name: z.string().min(2).max(80),
    email: z.email().toLowerCase(),
    subject: z.string().min(3).max(150),
    message: z.string().min(10).max(4000),
  })
  .strict();

export const updateTicketSchema = z
  .object({
    status: z.enum(["Open", "Answered", "Closed"]).optional(),
    response: z.string().max(4000).optional(),
  })
  .strict();

export const ticketQuerySchema = z
  .object({
    status: z.enum(["Open", "Answered", "Closed"]).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export type CreateTicketInput = z.infer<typeof createTicketSchema>;
export type UpdateTicketInput = z.infer<typeof updateTicketSchema>;
export type TicketQueryInput = z.infer<typeof ticketQuerySchema>;
