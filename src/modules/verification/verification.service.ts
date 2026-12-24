import type { Types } from "mongoose";

import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { NotificationService } from "../notification/notification.service.js";
import { Operator } from "../operator/operator.model.js";
import { OperatorService } from "../operator/operator.service.js";
import { VerificationRequest } from "./verification.model.js";
import type { ReviewVerificationInput, SubmitVerificationInput, VerificationQueryInput } from "./verification.schema.js";

const submit = async (userId: Types.ObjectId, payload: SubmitVerificationInput) => {
  const operator = await OperatorService.requireForUser(userId);
  const pending = await VerificationRequest.findOne({ operator: operator._id, status: "Pending" });
  if (pending) throw AppError.conflict("VERIFICATION_PENDING", "A verification request is already pending.");

  const request = await VerificationRequest.create({
    operator: operator._id,
    submittedBy: userId,
    ...payload,
    status: "Pending",
  });
  await OperatorService.setVerificationState(String(operator._id), {
    verificationStatus: "Pending",
    registrationNumber: payload.registrationNumber,
    verificationDocument: payload.documents[0],
  });
  return request;
};

const list = async (query: VerificationQueryInput) => {
  const pagination = parsePagination(query);
  const filter = query.status ? { status: query.status } : {};
  const [items, total] = await Promise.all([
    VerificationRequest.find(filter)
      .populate("operator", "name operatorType specialization city")
      .populate("submittedBy", "name email")
      .sort({ createdAt: 1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    VerificationRequest.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const getById = async (id: string) => {
  const request = await VerificationRequest.findById(id)
    .populate("operator", "name operatorType specialization city isVerified")
    .lean();
  if (!request) throw AppError.notFound("Verification request not found.", "VERIFICATION_NOT_FOUND");
  return request;
};

/** Admin decision — the reviewer id is injected from the session. */
const review = async (id: string, adminId: Types.ObjectId, payload: ReviewVerificationInput) => {
  const request = await VerificationRequest.findById(id);
  if (!request) throw AppError.notFound("Verification request not found.", "VERIFICATION_NOT_FOUND");
  if (request.status !== "Pending") {
    throw AppError.conflict("VERIFICATION_REVIEWED", "This request has already been reviewed.");
  }

  request.status = payload.decision;
  request.reviewedBy = adminId;
  request.reviewedAt = new Date();
  request.reviewNote = payload.reason ?? "";
  await request.save();

  await OperatorService.setVerificationState(String(request.operator), {
    verificationStatus: payload.decision,
    rejectionReason: payload.reason ?? "",
  });

  const owner = await Operator.findById(request.operator).select("userId").lean();
  if (owner) {
    try {
      await NotificationService.create({
        recipient: String(owner.userId),
        type: payload.decision === "Approved" ? "VERIFICATION_APPROVED" : "VERIFICATION_REJECTED",
        title: payload.decision === "Approved" ? "Verification approved" : "Verification rejected",
        message:
          payload.decision === "Approved"
            ? "Your operator profile is now verified and publicly visible."
            : `Your verification was rejected. ${payload.reason ?? ""}`.trim(),
        data: { requestId: String(request._id) },
      });
    } catch {
      // A notification failure never rolls back a moderation decision.
    }
  }
  return request;
};

export const VerificationService = { submit, list, getById, review };
