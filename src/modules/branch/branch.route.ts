import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { BranchController } from "./branch.controller.js";
import {
  branchIdParamSchema,
  branchQuerySchema,
  createBranchSchema,
  updateBranchSchema,
  updateBranchStatusSchema,
} from "./branch.validation.js";

const router = Router();

// Public catalogue of active branches for doctor search & booking flows.
router.get("/public", validate(branchQuerySchema, "query"), BranchController.listPublic);

// Summary counts & distinct cities (Admin: all, Operator: own organization).
router.get("/stats", requireAuth, requireRole("ADMIN", "OPERATOR"), BranchController.getStats);

// Authenticated branch listing (Admin: all, Operator: own org, User: active only).
router.get("/", requireAuth, validate(branchQuerySchema, "query"), BranchController.list);
router.get("/:id", requireAuth, validate(branchIdParamSchema, "params"), BranchController.getById);

// Admin-only mutations.
router.post("/", requireAuth, requireRole("ADMIN"), validate(createBranchSchema), BranchController.create);
router.patch(
  "/:id",
  requireAuth,
  requireRole("ADMIN"),
  validate(branchIdParamSchema, "params"),
  validate(updateBranchSchema),
  BranchController.update,
);
router.patch(
  "/:id/status",
  requireAuth,
  requireRole("ADMIN"),
  validate(branchIdParamSchema, "params"),
  validate(updateBranchStatusSchema),
  BranchController.updateStatus,
);
router.delete(
  "/:id",
  requireAuth,
  requireRole("ADMIN"),
  validate(branchIdParamSchema, "params"),
  BranchController.remove,
);

export const BranchRoutes = router;
