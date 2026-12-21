import { asyncHandler } from "../../shared/async-handler";
import { sendSuccess } from "../../shared/api-response";
import { DepartmentService } from "./department.service";

const list = asyncHandler(async (req, res) => {
  sendSuccess(res, await DepartmentService.list(req.query.active !== "false"));
});

const getById = asyncHandler(async (req, res) => {
  sendSuccess(res, await DepartmentService.getById(String(req.params.id)));
});

const create = asyncHandler(async (req, res) => {
  sendSuccess(res, await DepartmentService.create(req.body), { status: 201 });
});

const update = asyncHandler(async (req, res) => {
  sendSuccess(res, await DepartmentService.update(String(req.params.id), req.body));
});

const setActive = asyncHandler(async (req, res) => {
  sendSuccess(res, await DepartmentService.setActive(String(req.params.id), req.body.isActive));
});

export const DepartmentController = { list, getById, create, update, setActive };
