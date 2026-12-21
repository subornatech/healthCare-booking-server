import { asyncHandler } from "../../shared/async-handler";
import { sendSuccess } from "../../shared/api-response";
import { userIdOf } from "../../middlewares/auth";
import { UserService } from "./user.service";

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
  const { items, meta } = await UserService.listUsers(req.query);
  sendSuccess(res, items, { meta });
});

const setRole = asyncHandler(async (req, res) => {
  sendSuccess(res, await UserService.setRole(String(req.params.id), req.body.role), {
    message: "Role updated.",
  });
});

export const UserController = { getMe, updateMe, createUser, listUsers, setRole };
