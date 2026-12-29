import { userIdOf } from "../../middlewares/auth.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import type { SearchOperatorsInput, VerificationQueueInput } from "./operator.schema.js";
import { OperatorService } from "./operator.service.js";

/** Existing public list endpoint — now filtered, sorted and paginated. */
const getAllOperators = asyncHandler(async (req, res) => {
  const { items, meta } = await OperatorService.searchOperators(req.query as SearchOperatorsInput);
  sendSuccess(res, items, { meta });
});

/** Public doctor catalogue — always scoped to verified, active Doctors. */
const getDoctors = asyncHandler(async (req, res) => {
  const { items, meta } = await OperatorService.searchOperators({
    ...(req.query as SearchOperatorsInput),
    operatorType: "Doctor",
  });
  sendSuccess(res, items, { meta });
});

/** Existing create endpoint — identity now comes from the session. */
const createOperator = asyncHandler(async (req, res) => {
  sendSuccess(res, await OperatorService.createOperator(userIdOf(req), req.body), { status: 201 });
});

/** Existing detail endpoint. */
const getOperatorById = asyncHandler(async (req, res) => {
  sendSuccess(res, await OperatorService.getOperatorById(String(req.params.id)));
});

const getMine = asyncHandler(async (req, res) => {
  sendSuccess(res, await OperatorService.getMine(userIdOf(req)));
});

const updateMine = asyncHandler(async (req, res) => {
  sendSuccess(res, await OperatorService.updateMine(userIdOf(req), req.body));
});

const getFeatured = asyncHandler(async (_req, res) => {
  sendSuccess(res, await OperatorService.getFeatured());
});

const listForVerification = asyncHandler(async (req, res) => {
  const query = req.query as VerificationQueueInput;
  const { items, meta } = await OperatorService.listForVerification(query.status, query.page, query.limit);
  sendSuccess(res, items, { meta });
});

const setActive = asyncHandler(async (req, res) => {
  sendSuccess(res, await OperatorService.setActive(String(req.params.id), req.body.isActive));
});

export const OperatorController = {
  getAllOperators,
  getDoctors,
  createOperator,
  getOperatorById,
  getMine,
  updateMine,
  getFeatured,
  listForVerification,
  setActive,
};
