import type { AuthContext } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { WishlistQueryInput } from "./wishlist.schema.js";
import { WishlistService } from "./wishlist.service.js";

const add = asyncHandler(async (req, res) => {
  sendSuccess(res, await WishlistService.add(req.auth as AuthContext, String(req.params.operatorId)), { status: 201 });
});

const list = asyncHandler(async (req, res) => {
  const { items, meta } = await WishlistService.list(req.auth as AuthContext, req.query as WishlistQueryInput);
  sendSuccess(res, items, { meta });
});

const remove = asyncHandler(async (req, res) => {
  sendSuccess(res, await WishlistService.remove(req.auth as AuthContext, String(req.params.operatorId)));
});

const has = asyncHandler(async (req, res) => {
  sendSuccess(res, await WishlistService.has(req.auth as AuthContext, String(req.params.operatorId)));
});

export const WishlistController = { add, list, remove, has };
