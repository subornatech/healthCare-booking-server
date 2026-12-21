import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { DepartmentController } from "./department.controller";
import { createDepartmentSchema, setActiveDepartmentSchema, updateDepartmentSchema } from "./department.schema";

const router = Router();

router.get("/", DepartmentController.list);
router.get("/:id", DepartmentController.getById);

router.post("/", requireAuth, requireRole("ADMIN"), validate(createDepartmentSchema), DepartmentController.create);
router.patch("/:id", requireAuth, requireRole("ADMIN"), validate(updateDepartmentSchema), DepartmentController.update);
router.patch("/:id/status", requireAuth, requireRole("ADMIN"), validate(setActiveDepartmentSchema), DepartmentController.setActive);

export const DepartmentRoutes = router;
