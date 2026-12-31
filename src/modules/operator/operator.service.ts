import { Types, type QueryFilter } from "mongoose";

import { AppError } from "../../errors/app-error.js";
import { buildMeta, buildSort, parsePagination } from "../../shared/pagination.js";
import { Department } from "../department/department.model.js";
import type { IOperator, VerificationStatus } from "./operator.interface.js";
import { Operator } from "./operator.model.js";
import type { CreateOperatorInput, SearchOperatorsInput, UpdateOperatorInput } from "./operator.schema.js";

const SORTABLE = ["consultationFee", "ratingAverage", "experience", "name", "createdAt"] as const;
const EDITABLE_FIELDS = [
  "name", "phone", "profileImage", "bio", "address", "city", "country", "department", "branch",
  "specialization", "qualification", "experience", "consultationFee", "clinicName", "services", "modes",
  "openHours", "closeHours",
] as const;
type OperatorFilter = QueryFilter<IOperator>;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Public catalogue: only verified, active operators are discoverable. */
const searchOperators = async (query: SearchOperatorsInput) => {
  const pagination = parsePagination(query);
  const filter: OperatorFilter = { isVerified: true, isActive: true };

  if (query.operatorType) filter.operatorType = query.operatorType;
  if (query.department) filter.department = new Types.ObjectId(query.department);
  if (query.branch) filter.branch = new Types.ObjectId(query.branch);
  if (query.minFee !== undefined || query.maxFee !== undefined) {
    filter.consultationFee = {
      ...(query.minFee !== undefined ? { $gte: query.minFee } : {}),
      ...(query.maxFee !== undefined ? { $lte: query.maxFee } : {}),
    };
  }
  if (query.minRating !== undefined) filter.ratingAverage = { $gte: query.minRating };
  if (query.city) filter.city = new RegExp(`^${escapeRegex(query.city.trim())}$`, "i");
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search.trim()), "i");
    filter.$or = [
      { name: pattern },
      { specialization: pattern },
      { qualification: pattern },
      { bio: pattern },
    ];
  }
  if (query.mode) filter.modes = query.mode;

  const sort = buildSort(query.sortBy, query.sortOrder, SORTABLE, "ratingAverage");
  const [items, total] = await Promise.all([
    Operator.find(filter)
      .select("-verificationDocument -rejectionReason")
      .populate("department", "name slug")
      .populate("branch", "name code city address status")
      .sort(sort)
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Operator.countDocuments(filter),
  ]);

  return { items, meta: buildMeta(total, pagination) };
};

/** Kept under the original name so existing callers continue to work. */
const getAllOperators = searchOperators;

/**
 * Create an operator profile for the authenticated user. `userId` is supplied
 * by the middleware, never by the request body.
 */
const createOperator = async (userId: Types.ObjectId, payload: CreateOperatorInput) => {
  const duplicate = await Operator.findOne({ $or: [{ email: payload.email }, { phone: payload.phone }, { userId }] });
  if (duplicate) {
    throw AppError.conflict("OPERATOR_EXISTS", "An operator with these details already exists.");
  }

  if (payload.department) {
    const department = await Department.exists({ _id: payload.department });
    if (!department) throw AppError.notFound("Department not found.", "DEPARTMENT_NOT_FOUND");
  }

  // Allow-list — `isVerified`, `role`, `ratingAverage` etc. can never be set here.
  const createFields = [...EDITABLE_FIELDS, "operatorType", "email"] as const;
  const safePayload: Record<string, unknown> = {};
  for (const field of createFields) {
    if ((payload as Record<string, unknown>)[field] !== undefined) {
      safePayload[field] = (payload as Record<string, unknown>)[field];
    }
  }

  return Operator.create({
    ...safePayload,
    userId,
    modes: payload.modes ?? ["In-Person", "Online"],
    verificationStatus: "Pending",
    isVerified: false,
    isActive: true,
  });
};

const getOperatorById = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");
  }
  const operator = await Operator.findById(id)
    .select("-verificationDocument -rejectionReason")
    .populate("department", "name slug")
    .populate("branch", "name code city address phone email openTime closeTime status")
    .lean();
  if (!operator) throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");
  return operator;
};

/** Resolve the operator document that belongs to an authenticated user. */
const resolveForUser = async (userId: Types.ObjectId) => Operator.findOne({ userId }).lean();

const requireForUser = async (userId: Types.ObjectId) => {
  const operator = await resolveForUser(userId);
  if (!operator) throw AppError.forbidden("An operator profile is required for this action.");
  return operator;
};

const getMine = requireForUser;

const updateMine = async (userId: Types.ObjectId, payload: UpdateOperatorInput) => {
  if (payload.department) {
    const department = await Department.exists({ _id: payload.department });
    if (!department) throw AppError.notFound("Department not found.", "DEPARTMENT_NOT_FOUND");
  }
  // Never allow a client to write moderation/rating/identity fields here.
  const editable: UpdateOperatorInput = Object.fromEntries(
    Object.entries(payload).filter(([key]) => EDITABLE_FIELDS.includes(key as never)),
  ) as UpdateOperatorInput;
  const operator = await Operator.findOneAndUpdate(
    { userId },
    { $set: editable },
    { returnDocument: "after", runValidators: true },
  );
  if (!operator) throw AppError.notFound("Operator profile not found.", "OPERATOR_NOT_FOUND");
  return operator;
};

const getFeatured = async () =>
  Operator.find({ isVerified: true, isActive: true, operatorType: "Doctor" })
    .select("-verificationDocument -rejectionReason")
    .populate("department", "name slug")
    .sort({ ratingAverage: -1, ratingCount: -1 })
    .limit(6)
    .lean();

const listForVerification = async (status: VerificationStatus | undefined, page: unknown, limit: unknown) => {
  const pagination = parsePagination({ page, limit });
  const filter = status ? { verificationStatus: status } : {};
  const [items, total] = await Promise.all([
    Operator.find(filter).sort({ createdAt: 1, _id: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    Operator.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const setVerificationState = async (
  id: string,
  patch: {
    verificationStatus: VerificationStatus;
    rejectionReason?: string;
    registrationNumber?: string;
    verificationDocument?: string;
  },
) => {
  const operator = await Operator.findByIdAndUpdate(
    id,
    {
      $set: {
        ...patch,
        rejectionReason: patch.rejectionReason ?? "",
        ...(patch.verificationStatus === "Approved" ? { isVerified: true } : { isVerified: false }),
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!operator) throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");
  return operator;
};

const setActive = async (id: string, isActive: boolean) => {
  const operator = await Operator.findByIdAndUpdate(id, { $set: { isActive } }, { new: true });
  if (!operator) throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");
  return operator;
};

const applyRating = async (operatorId: Types.ObjectId, oldRating: number | null, newRating: number | null) => {
  const operator = await Operator.findById(operatorId);
  if (!operator) return;
  const count = (operator.ratingCount ?? 0) + (newRating !== null ? 1 : 0) - (oldRating !== null ? 1 : 0);
  const total = (operator.ratingAverage ?? 0) * (operator.ratingCount ?? 0)
    - (oldRating ?? 0)
    + (newRating ?? 0);
  operator.ratingCount = Math.max(0, count);
  operator.ratingAverage = operator.ratingCount > 0 ? Math.round((total / operator.ratingCount) * 100) / 100 : 0;
  await operator.save();
};

export const OperatorService = {
  getAllOperators,
  searchOperators,
  createOperator,
  getOperatorById,
  getMine,
  updateMine,
  resolveForUser,
  requireForUser,
  getFeatured,
  listForVerification,
  setVerificationState,
  setActive,
  applyRating,
};
