import { AppError } from "../../errors/app-error";
import { Department } from "./department.model";
import type { CreateDepartmentInput, UpdateDepartmentInput } from "./department.schema";

const list = async (onlyActive = true) => {
  const filter = onlyActive ? { isActive: true } : {};
  return Department.find(filter).sort({ displayOrder: 1, name: 1 }).lean();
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

export const DepartmentService = { list, getById, create, update, setActive };
