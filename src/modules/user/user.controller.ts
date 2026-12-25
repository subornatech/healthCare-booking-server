import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import { userIdOf } from "../../middlewares/auth.js";
import type { ListUsersQueryInput } from "./user.schema.js";
import { UserService } from "./user.service.js";

const getMe = asyncHandler(async (req, res) => {
  sendSuccess(res, await UserService.getMe(userIdOf(req)));
});

const updateMe = asyncHandler(async (req, res) => {
  sendSuccess(res, await UserService.updateProfile(userIdOf(req), req.body), {
    message: "Profile updated.",
  });
});

const createUser = asyncHandler(async (req, res) => {
  sendSuccess(res, await UserService.createUser(req.body), { status: 201 });
});

const listUsers = asyncHandler(async (req, res) => {
  const { items, meta } = await UserService.listUsers(req.query as ListUsersQueryInput);
  sendSuccess(res, items, { meta });
});

const setRole = asyncHandler(async (req, res) => {
  sendSuccess(res, await UserService.setRole(String(req.params.id), req.body.role), {
    message: "Role updated.",
  });
});

export const UserController = { getMe, updateMe, createUser, listUsers, setRole };
