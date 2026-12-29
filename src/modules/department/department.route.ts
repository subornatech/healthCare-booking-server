import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { DepartmentController } from "./department.controller.js";
import { createDepartmentSchema, setActiveDepartmentSchema, updateDepartmentSchema } from "./department.schema.js";

const router = Router();

router.get("/", DepartmentController.list);
router.get("/:id", DepartmentController.getById);

router.post("/", requireAuth, requireRole("ADMIN"), validate(createDepartmentSchema), DepartmentController.create);
router.patch("/:id", requireAuth, requireRole("ADMIN"), validate(updateDepartmentSchema), DepartmentController.update);
router.patch("/:id/status", requireAuth, requireRole("ADMIN"), validate(setActiveDepartmentSchema), DepartmentController.setActive);
router.delete("/:id", requireAuth, requireRole("ADMIN"), DepartmentController.remove);

export const DepartmentRoutes = router;
