import type { Types } from "mongoose";

import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import type { IUser } from "./user.interface.js";
import { User } from "./user.model.js";
import type { CreateUserInput, UpdateProfileInput } from "./user.schema.js";

/** Roles are read from the database, not from a client payload. */
async function requireUser(id: Types.ObjectId | string) {
  const user = await User.findById(id);
  if (!user) throw AppError.notFound("User not found.", "USER_NOT_FOUND");
  return user;
}

const getMe = async (userId: Types.ObjectId) => requireUser(userId);

const PROFILE_FIELDS = ["name", "bio", "phone", "image"] as const;

const updateProfile = async (userId: Types.ObjectId, payload: UpdateProfileInput) => {
  const user = await requireUser(userId);
  // Defence in depth: even a direct service call cannot assign `role`.
  for (const field of PROFILE_FIELDS) {
    if (payload[field] !== undefined) (user as unknown as Record<string, unknown>)[field] = payload[field];
  }
  await user.save();
  return user;
};

const createUser = async (payload: CreateUserInput) => {
  const existing = await User.findOne({ email: payload.email });
  if (existing) throw AppError.conflict("EMAIL_IN_USE", "That email is already registered.");
  return User.create({ ...payload, emailVerified: payload.emailVerified ?? false });
};

const listUsers = async (query: { page?: unknown; limit?: unknown; role?: unknown }) => {
  const pagination = parsePagination(query);
  const filter = query.role ? { role: String(query.role) } : {};
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1, _id: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    User.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

/** Guard: never allow the last ADMIN to be demoted. */
const setRole = async (id: string, role: IUser["role"]) => {
  const user = await requireUser(id);
  if (user.role === "ADMIN" && role !== "ADMIN") {
    const admins = await User.countDocuments({ role: "ADMIN" });
    if (admins <= 1) {
      throw AppError.conflict("LAST_ADMIN", "The last administrator cannot be demoted.");
    }
  }
  user.role = role;
  await user.save();
  return user;
};

export const UserService = { getMe, updateProfile, createUser, listUsers, setRole, requireUser };
