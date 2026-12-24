import express from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { OperatorController } from "./operator.controller.js";
import {
  createOperatorSchema,
  searchOperatorsSchema,
  setActiveSchema,
  updateOperatorSchema,
  verificationQueueSchema,
} from "./operator.schema.js";

const router = express.Router();

// ── Preserved original endpoints ─────────────────────────────────────
router.get("/", validate(searchOperatorsSchema, "query"), OperatorController.getAllOperators);
router.post("/", requireAuth, requireRole("OPERATOR"), validate(createOperatorSchema), OperatorController.createOperator);

// Static paths must precede "/:id".
router.get("/featured", OperatorController.getFeatured);
router.get("/me", requireAuth, requireRole("OPERATOR"), OperatorController.getMine);
router.patch("/me", requireAuth, requireRole("OPERATOR"), validate(updateOperatorSchema), OperatorController.updateMine);

// Admin moderation.
router.get(
  "/admin/queue",
  requireAuth,
  requireRole("ADMIN"),
  validate(verificationQueueSchema, "query"),
  OperatorController.listForVerification,
);
router.patch("/admin/:id/status", requireAuth, requireRole("ADMIN"), validate(setActiveSchema), OperatorController.setActive);

router.get("/:id", OperatorController.getOperatorById);

export const OperatorRoutes = router;
