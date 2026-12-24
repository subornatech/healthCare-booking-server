import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { WishlistController } from "./wishlist.controller.js";
import { wishlistQuerySchema } from "./wishlist.schema.js";

const router = Router();

router.use(requireAuth, requireRole("USER"));
router.get("/", validate(wishlistQuerySchema, "query"), WishlistController.list);
router.get("/:operatorId", WishlistController.has);
router.post("/:operatorId", WishlistController.add);
router.delete("/:operatorId", WishlistController.remove);

export const WishlistRoutes = router;
