import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { UserController } from "./user.controller";
import { createUserSchema, setRoleSchema, updateProfileSchema } from "./user.schema";

const router = Router();

router.get("/me", requireAuth, UserController.getMe);
router.patch("/me", requireAuth, validate(updateProfileSchema), UserController.updateMe);

// Admin-only user management — identity/role never comes from the request body.
router.get("/", requireAuth, requireRole("ADMIN"), UserController.listUsers);
router.post("/", requireAuth, requireRole("ADMIN"), validate(createUserSchema), UserController.createUser);
router.patch("/:id/role", requireAuth, requireRole("ADMIN"), validate(setRoleSchema), UserController.setRole);

export const UserRoutes = router;
