import { AppError } from "../../errors/app-error.js";
import { Operator } from "../operator/operator.model.js";
import { Department } from "./department.model.js";
import type { CreateDepartmentInput, UpdateDepartmentInput } from "./department.schema.js";

const list = async (onlyActive = true) => {
  const filter = onlyActive ? { isActive: true } : {};
  const [departments, counts] = await Promise.all([
    Department.find(filter).sort({ displayOrder: 1, name: 1 }).lean(),
    Operator.aggregate<{ _id: unknown; doctorCount: number }>([
      {
        $match: {
          isVerified: true,
          isActive: true,
          operatorType: "Doctor",
          department: { $ne: null },
        },
      },
      { $group: { _id: "$department", doctorCount: { $sum: 1 } } },
    ]),
  ]);

  const countByDepartment = new Map(counts.map((row) => [String(row._id), row.doctorCount]));
  return departments.map((department) => ({
    ...department,
    doctorCount: countByDepartment.get(String(department._id)) ?? 0,
  }));
};

const getById = async (id: string) => {
  const department = await Department.findById(id).lean();
  if (!department) throw AppError.notFound("Department not found.", "DEPARTMENT_NOT_FOUND");
  return department;
};

const create = async (payload: CreateDepartmentInput) => {
  const exists = await Department.findOne({ $or: [{ name: payload.name }, { slug: payload.slug }] });
  if (exists) throw AppError.conflict("DEPARTMENT_EXISTS", "A department with that name or slug exists.");
  return Department.create(payload);
};

const EDITABLE = ["name", "slug", "description", "icon", "isActive", "displayOrder"] as const;

const update = async (id: string, payload: UpdateDepartmentInput) => {
  const department = await Department.findById(id);
  if (!department) throw AppError.notFound("Department not found.", "DEPARTMENT_NOT_FOUND");
  for (const field of EDITABLE) {
    if (payload[field] !== undefined) (department as unknown as Record<string, unknown>)[field] = payload[field];
  }
  await department.save();
  return department;
};

const setActive = async (id: string, isActive: boolean) => update(id, { isActive } as UpdateDepartmentInput);

/** Safe delete: refuses to remove a department that still has assigned operators. */
const remove = async (id: string) => {
  const department = await Department.findById(id);
  if (!department) throw AppError.notFound("Department not found.", "DEPARTMENT_NOT_FOUND");
  const inUse = await Operator.exists({ department: department._id });
  if (inUse) {
    throw AppError.conflict(
      "DEPARTMENT_IN_USE",
      "Cannot delete a department with assigned doctors or clinics. Deactivate it instead.",
    );
  }
  await department.deleteOne();
  return { id };
};

export const DepartmentService = { list, getById, create, update, setActive, remove };
