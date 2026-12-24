import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { Operator } from "../operator/operator.model.js";
import { SavedSpecialist } from "./wishlist.model.js";
import type { WishlistQueryInput } from "./wishlist.schema.js";

const add = async (actor: AuthContext, operatorId: string) => {
  const operator = await Operator.findById(operatorId).select("_id isVerified isActive").lean();
  if (!operator || !operator.isVerified || !operator.isActive) {
    throw AppError.notFound("Specialist not found.", "OPERATOR_NOT_FOUND");
  }
  if (await SavedSpecialist.exists({ patient: actor.userId, operator: operatorId })) {
    throw AppError.conflict("ALREADY_SAVED", "This specialist is already in your wishlist.");
  }
  return SavedSpecialist.create({ patient: actor.userId, operator: operator._id });
};

const list = async (actor: AuthContext, query: WishlistQueryInput) => {
  const pagination = parsePagination(query);
  const filter = { patient: actor.userId };
  const [items, total] = await Promise.all([
    SavedSpecialist.find(filter)
      .populate("operator", "name specialization operatorType city consultationFee ratingAverage profileImage")
      .sort({ createdAt: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    SavedSpecialist.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const remove = async (actor: AuthContext, operatorId: string) => {
  const result = await SavedSpecialist.deleteOne({ patient: actor.userId, operator: operatorId });
  if (result.deletedCount === 0) throw AppError.notFound("Saved specialist not found.", "WISHLIST_NOT_FOUND");
  return { operatorId };
};

const has = async (actor: AuthContext, operatorId: string) => ({
  saved: !!(await SavedSpecialist.exists({ patient: actor.userId, operator: operatorId })),
});

export const WishlistService = { add, list, remove, has };
