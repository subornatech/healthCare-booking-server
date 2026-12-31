import { Types, type QueryFilter } from "mongoose";

import { AppError } from "../../errors/app-error.js";
import type { AuthContext } from "../../middlewares/auth.js";
import { buildMeta, buildSort, parsePagination } from "../../shared/pagination.js";
import { Appointment } from "../appointment/appointment.model.js";
import { Department } from "../department/department.model.js";
import { Operator } from "../operator/operator.model.js";
import { Slot } from "../slot/slot.model.js";
import type { BranchStatus, IBranch } from "./branch.interface.js";
import { Branch } from "./branch.model.js";
import type { BranchQueryInput, CreateBranchInput, UpdateBranchInput } from "./branch.validation.js";

const SORTABLE = ["name", "code", "city", "status", "createdAt"] as const;
const PARENT_SELECT = "name clinicName operatorType organizationType city country phone email isActive isVerified";
const DEPARTMENT_SELECT = "name slug icon isActive";

type BranchFilter = QueryFilter<IBranch>;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}

async function ensureParentClinicExists(parentOperatorId: string) {
  const parent = await Operator.findById(parentOperatorId).select("_id operatorType clinicName name").lean();
  if (!parent) {
    throw AppError.notFound("Parent clinic or hospital was not found.", "PARENT_OPERATOR_NOT_FOUND");
  }
  if (parent.operatorType !== "Clinic") {
    throw AppError.badRequest(
      "INVALID_PARENT_OPERATOR",
      "Branches can only be assigned to a clinic or hospital operator.",
    );
  }
  return parent;
}

async function ensureDepartmentsExist(departmentIds: string[]) {
  if (departmentIds.length === 0) return;
  const uniqueIds = [...new Set(departmentIds)];
  const count = await Department.countDocuments({
    _id: { $in: uniqueIds.map((id) => new Types.ObjectId(id)) },
  });
  if (count !== uniqueIds.length) {
    throw AppError.badRequest(
      "INVALID_DEPARTMENT",
      "One or more selected departments do not exist.",
    );
  }
}

function applyQueryFilters(baseFilter: BranchFilter, query: BranchQueryInput): BranchFilter {
  const filter: BranchFilter = { ...baseFilter };

  if (query.city) {
    filter.city = new RegExp(`^${escapeRegex(query.city.trim())}$`, "i");
  }
  if (query.department) {
    filter.departments = new Types.ObjectId(query.department);
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search.trim()), "i");
    filter.$or = [
      { name: pattern },
      { code: pattern },
      { city: pattern },
      { address: pattern },
      { email: pattern },
    ];
  }

  return filter;
}

function buildRoleScopedFilter(actor: AuthContext, query: BranchQueryInput): BranchFilter {
  if (actor.role === "ADMIN") {
    const filter: BranchFilter = {};
    if (query.parentOperator) filter.parentOperator = new Types.ObjectId(query.parentOperator);
    if (query.status) filter.status = query.status;
    return filter;
  }

  if (actor.role === "OPERATOR") {
    if (!actor.operatorId) {
      throw AppError.forbidden("An operator profile is required to view organization branches.");
    }
    if (query.parentOperator && query.parentOperator !== String(actor.operatorId)) {
      throw AppError.forbidden("You can only view branches belonging to your own organization.");
    }
    const filter: BranchFilter = { parentOperator: actor.operatorId };
    if (query.status) filter.status = query.status;
    return filter;
  }

  // Patients (USER) can only see active branches.
  const filter: BranchFilter = { status: "Active" };
  if (query.parentOperator) filter.parentOperator = new Types.ObjectId(query.parentOperator);
  return filter;
}

const list = async (actor: AuthContext, query: BranchQueryInput) => {
  const pagination = parsePagination(query);
  const roleFilter = buildRoleScopedFilter(actor, query);
  const filter = applyQueryFilters(roleFilter, query);
  const sort = buildSort(query.sortBy, query.sortOrder, SORTABLE, "createdAt");

  const [items, total] = await Promise.all([
    Branch.find(filter)
      .populate("parentOperator", PARENT_SELECT)
      .populate("departments", DEPARTMENT_SELECT)
      .sort(sort)
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Branch.countDocuments(filter),
  ]);

  return { items, meta: buildMeta(total, pagination) };
};

/** Public endpoint for doctor search and booking pages — returns active branches only. */
const listPublic = async (query: BranchQueryInput) => {
  const pagination = parsePagination(query);
  const baseFilter: BranchFilter = { status: "Active" };
  if (query.parentOperator) {
    baseFilter.parentOperator = new Types.ObjectId(query.parentOperator);
  }
  const filter = applyQueryFilters(baseFilter, query);
  const sort = buildSort(query.sortBy, query.sortOrder, SORTABLE, "name");

  const [items, total] = await Promise.all([
    Branch.find(filter)
      .select("-__v")
      .populate("parentOperator", "name clinicName operatorType city country")
      .populate("departments", "name slug icon")
      .sort(sort)
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Branch.countDocuments(filter),
  ]);

  return { items, meta: buildMeta(total, pagination) };
};

const getStats = async (actor: AuthContext) => {
  const scope: BranchFilter = {};
  if (actor.role === "OPERATOR") {
    if (!actor.operatorId) {
      throw AppError.forbidden("An operator profile is required to view branch statistics.");
    }
    scope.parentOperator = actor.operatorId;
  } else if (actor.role === "USER") {
    scope.status = "Active";
  }

  const [counts, cities] = await Promise.all([
    Branch.aggregate<{ _id: BranchStatus; count: number }>([
      { $match: scope },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Branch.distinct("city", scope),
  ]);

  const countMap = new Map(counts.map((row) => [row._id, row.count]));
  const active = countMap.get("Active") ?? 0;
  const inactive = countMap.get("Inactive") ?? 0;

  return {
    total: active + inactive,
    active,
    inactive,
    cities: (cities as string[])
      .filter((city) => typeof city === "string" && city.trim().length > 0)
      .sort((a, b) => a.localeCompare(b)),
  };
};

const getById = async (actor: AuthContext, id: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Branch not found.", "BRANCH_NOT_FOUND");
  }

  const branch = await Branch.findById(id)
    .populate("parentOperator", PARENT_SELECT)
    .populate("departments", DEPARTMENT_SELECT)
    .lean();

  if (!branch) {
    throw AppError.notFound("Branch not found.", "BRANCH_NOT_FOUND");
  }

  const parentId = String(
    (branch.parentOperator as { _id?: Types.ObjectId } | Types.ObjectId)?._id ?? branch.parentOperator,
  );

  if (actor.role === "OPERATOR") {
    if (!actor.operatorId || parentId !== String(actor.operatorId)) {
      throw AppError.forbidden("You can only view branches belonging to your own organization.");
    }
  } else if (actor.role === "USER" && branch.status !== "Active") {
    throw AppError.notFound("Branch not found.", "BRANCH_NOT_FOUND");
  }

  return branch;
};

const create = async (payload: CreateBranchInput) => {
  await ensureParentClinicExists(payload.parentOperator);
  await ensureDepartmentsExist(payload.departments);

  const normalizedCode = payload.code.trim().toUpperCase();
  const duplicate = await Branch.exists({
    parentOperator: new Types.ObjectId(payload.parentOperator),
    code: normalizedCode,
  });
  if (duplicate) {
    throw AppError.conflict(
      "BRANCH_CODE_EXISTS",
      `Branch code "${normalizedCode}" already exists for this clinic/hospital.`,
      [{ path: "code", message: "Branch code must be unique within the organization" }],
    );
  }

  try {
    const created = await Branch.create({
      parentOperator: new Types.ObjectId(payload.parentOperator),
      name: payload.name,
      code: normalizedCode,
      address: payload.address,
      city: payload.city,
      country: payload.country,
      phone: payload.phone,
      email: payload.email,
      openTime: payload.openTime,
      closeTime: payload.closeTime,
      departments: [...new Set(payload.departments)].map((id) => new Types.ObjectId(id)),
      description: payload.description ?? "",
      status: payload.status ?? "Active",
    });

    return Branch.findById(created._id)
      .populate("parentOperator", PARENT_SELECT)
      .populate("departments", DEPARTMENT_SELECT)
      .lean();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw AppError.conflict(
        "BRANCH_CODE_EXISTS",
        `Branch code "${normalizedCode}" already exists for this clinic/hospital.`,
        [{ path: "code", message: "Branch code must be unique within the organization" }],
      );
    }
    throw error;
  }
};

const update = async (id: string, payload: UpdateBranchInput) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Branch not found.", "BRANCH_NOT_FOUND");
  }

  const branch = await Branch.findById(id);
  if (!branch) {
    throw AppError.notFound("Branch not found.", "BRANCH_NOT_FOUND");
  }

  const targetParentId = payload.parentOperator ?? String(branch.parentOperator);
  const targetCode = (payload.code ?? branch.code).trim().toUpperCase();
  const targetOpenTime = payload.openTime ?? branch.openTime;
  const targetCloseTime = payload.closeTime ?? branch.closeTime;

  if (targetCloseTime <= targetOpenTime) {
    throw AppError.badRequest("VALIDATION_ERROR", "Closing time must be after opening time.", [
      { path: "closeTime", message: "Closing time must be after opening time" },
    ]);
  }

  if (payload.parentOperator) {
    await ensureParentClinicExists(payload.parentOperator);
  }
  if (payload.departments !== undefined) {
    await ensureDepartmentsExist(payload.departments);
  }

  if (payload.code !== undefined || payload.parentOperator !== undefined) {
    const duplicate = await Branch.exists({
      _id: { $ne: branch._id },
      parentOperator: new Types.ObjectId(targetParentId),
      code: targetCode,
    });
    if (duplicate) {
      throw AppError.conflict(
        "BRANCH_CODE_EXISTS",
        `Branch code "${targetCode}" already exists for this clinic/hospital.`,
        [{ path: "code", message: "Branch code must be unique within the organization" }],
      );
    }
  }

  if (payload.parentOperator !== undefined) {
    branch.parentOperator = new Types.ObjectId(payload.parentOperator);
  }
  if (payload.name !== undefined) branch.name = payload.name;
  if (payload.code !== undefined) branch.code = targetCode;
  if (payload.address !== undefined) branch.address = payload.address;
  if (payload.city !== undefined) branch.city = payload.city;
  if (payload.country !== undefined) branch.country = payload.country;
  if (payload.phone !== undefined) branch.phone = payload.phone;
  if (payload.email !== undefined) branch.email = payload.email;
  if (payload.openTime !== undefined) branch.openTime = payload.openTime;
  if (payload.closeTime !== undefined) branch.closeTime = payload.closeTime;
  if (payload.departments !== undefined) {
    branch.departments = [...new Set(payload.departments)].map((deptId) => new Types.ObjectId(deptId));
  }
  if (payload.description !== undefined) branch.description = payload.description;
  if (payload.status !== undefined) branch.status = payload.status;

  try {
    await branch.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw AppError.conflict(
        "BRANCH_CODE_EXISTS",
        `Branch code "${targetCode}" already exists for this clinic/hospital.`,
        [{ path: "code", message: "Branch code must be unique within the organization" }],
      );
    }
    throw error;
  }

  return Branch.findById(branch._id)
    .populate("parentOperator", PARENT_SELECT)
    .populate("departments", DEPARTMENT_SELECT)
    .lean();
};

const updateStatus = async (id: string, status: BranchStatus) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Branch not found.", "BRANCH_NOT_FOUND");
  }

  const branch = await Branch.findByIdAndUpdate(
    id,
    { $set: { status } },
    { returnDocument: "after", runValidators: true },
  )
    .populate("parentOperator", PARENT_SELECT)
    .populate("departments", DEPARTMENT_SELECT)
    .lean();

  if (!branch) {
    throw AppError.notFound("Branch not found.", "BRANCH_NOT_FOUND");
  }
  return branch;
};

/** Safe delete: blocks removal when active appointments, slots, or doctors reference this branch. */
const remove = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Branch not found.", "BRANCH_NOT_FOUND");
  }

  const branch = await Branch.findById(id);
  if (!branch) {
    throw AppError.notFound("Branch not found.", "BRANCH_NOT_FOUND");
  }

  const [hasActiveAppointments, hasActiveSlots, hasAssignedOperators] = await Promise.all([
    Appointment.exists({
      branch: branch._id,
      status: { $in: ["Pending", "Confirmed", "InProgress"] },
    }),
    Slot.exists({
      branch: branch._id,
      status: { $in: ["Available", "Booked"] },
    }),
    Operator.exists({ branch: branch._id }),
  ]);

  if (hasActiveAppointments || hasActiveSlots || hasAssignedOperators) {
    const reasons: string[] = [];
    if (hasActiveAppointments) reasons.push("active appointments");
    if (hasActiveSlots) reasons.push("scheduled slots");
    if (hasAssignedOperators) reasons.push("assigned doctors/operators");

    throw AppError.conflict(
      "BRANCH_IN_USE",
      `Cannot delete this branch because it has ${reasons.join(", ")}. Deactivate it instead.`,
    );
  }

  await branch.deleteOne();
  return { id: String(branch._id) };
};

export const BranchService = {
  list,
  listPublic,
  getStats,
  getById,
  create,
  update,
  updateStatus,
  remove,
};
