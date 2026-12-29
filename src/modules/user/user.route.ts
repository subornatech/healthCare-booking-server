import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { UploadController } from "../upload/upload.controller.js";
import { profileImageUploadSchema } from "../upload/upload.schema.js";
import { UserController } from "./user.controller.js";
import {
  createUserSchema,
  listUsersQuerySchema,
  setRoleSchema,
  updateProfileSchema,
} from "./user.schema.js";

const router = Router();

router.get("/me", requireAuth, UserController.getMe);
router.patch("/me", requireAuth, validate(updateProfileSchema), UserController.updateMe);
router.post("/me/avatar", requireAuth, validate(profileImageUploadSchema), UploadController.profileImage);

// Admin-only user management — identity/role never comes from the request body.
router.get("/", requireAuth, requireRole("ADMIN"), validate(listUsersQuerySchema, "query"), UserController.listUsers);
router.post("/", requireAuth, requireRole("ADMIN"), validate(createUserSchema), UserController.createUser);
router.patch("/:id/role", requireAuth, requireRole("ADMIN"), validate(setRoleSchema), UserController.setRole);

export const UserRoutes = router;
