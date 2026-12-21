import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { TicketController } from "./ticket.controller";
import { createTicketSchema, ticketQuerySchema, updateTicketSchema } from "./ticket.schema";

const router = Router();

// Public contact form.
router.post("/", validate(createTicketSchema), TicketController.create);

// Admin support queue.
router.use(requireAuth, requireRole("ADMIN"));
router.get("/", validate(ticketQuerySchema, "query"), TicketController.list);
router.get("/:id", TicketController.getById);
router.patch("/:id", validate(updateTicketSchema), TicketController.update);

export const TicketRoutes = router;
