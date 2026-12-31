import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { SlotController } from "./slot.controller.js";
import { createBulkSlotsSchema, createSlotSchema, slotQuerySchema, updateSlotSchema } from "./slot.schema.js";

const router = Router();

router.get("/", validate(slotQuerySchema, "query"), SlotController.list);
router.get("/mine", requireAuth, requireRole("OPERATOR"), SlotController.mine);
router.get("/:id", SlotController.getById);

router.post("/", requireAuth, requireRole("OPERATOR"), validate(createSlotSchema), SlotController.create);
router.post("/bulk", requireAuth, requireRole("OPERATOR"), validate(createBulkSlotsSchema), SlotController.createBulk);
router.patch("/:id", requireAuth, requireRole("OPERATOR"), validate(updateSlotSchema), SlotController.update);
router.delete("/:id", requireAuth, requireRole("OPERATOR"), SlotController.remove);

export const SlotRoutes = router;
