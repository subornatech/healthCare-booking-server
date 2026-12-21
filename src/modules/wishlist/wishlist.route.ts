import { Router } from "express";

import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { WishlistController } from "./wishlist.controller";
import { wishlistQuerySchema } from "./wishlist.schema";

const router = Router();

router.use(requireAuth, requireRole("USER"));
router.get("/", validate(wishlistQuerySchema, "query"), WishlistController.list);
router.get("/:operatorId", WishlistController.has);
router.post("/:operatorId", WishlistController.add);
router.delete("/:operatorId", WishlistController.remove);

export const WishlistRoutes = router;
