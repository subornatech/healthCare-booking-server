import { Router } from "express";

import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { UploadController } from "./upload.controller.js";
import { profileImageUploadSchema } from "./upload.schema.js";

const router = Router();

router.post(
  "/profile-image",
  requireAuth,
  validate(profileImageUploadSchema),
  UploadController.profileImage,
);

export const UploadRoutes = router;
