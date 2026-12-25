import { Types } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { logger } from "../../shared/logger.js";
import { AnalyticsService } from "../analytics/analytics.service.js";
import { Appointment } from "../appointment/appointment.model.js";
import { NotificationService } from "../notification/notification.service.js";
import type { IOperator } from "../operator/operator.interface.js";
import { Operator } from "../operator/operator.model.js";
import { OperatorService } from "../operator/operator.service.js";
import { PaymentService } from "../payment/payment.service.js";
import type { PaymentQueryInput } from "../payment/payment.schema.js";
import { User } from "../user/user.model.js";
import type { Role } from "../user/user.interface.js";
import { UserService } from "../user/user.service.js";
import type { IVerificationRequest } from "../verification/verification.interface.js";
import { VerificationRequest } from "../verification/verification.model.js";
import type { AuditAction, AuditTargetType } from "./admin.interface.js";
import { AuditLog } from "./admin.model.js";
import type {
  AdminAppointmentsQueryInput,
  AdminDoctorsQueryInput,
  AuditLogQueryInput,
  PendingDoctorsQueryInput,
  VerifyDoctorInput,
} from "./admin.schema.js";

const log = logger.child("admin");

type OperatorLean = IOperator & { _id: Types.ObjectId };
type ReviewerRef = { _id: Types.ObjectId; name?: string; email?: string } | null;
type VerificationRequestLean = IVerificationRequest & {
  _id: Types.ObjectId;
  reviewedBy?: Types.ObjectId | ReviewerRef;
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function notifyOwner(operator: OperatorLean, title: string, message: string, data?: Record<string, unknown>) {
  try {
    await NotificationService.create({
      recipient: String(operator.userId),
      type: "SYSTEM",
      title,
      message,
      ...(data ? { data } : {}),
    });
  } catch {
    // Notification delivery is non-critical and must never roll back moderation.
  }
}

async function recordAudit(
  actor: AuthContext,
  action: AuditAction,
  targetType: AuditTargetType,
  targetId: Types.ObjectId,
  summary: string,
  metadata: Record<string, unknown> = {},
) {
  try {
    await AuditLog.create({
      actor: actor.userId,
      action,
      targetType,
      targetId,
      summary,
      metadata,
    });
  } catch (error) {
    log.error("Failed to write audit log", { action, error: String(error) });
  }
}

function serializeVerificationRequest(request: VerificationRequestLean | undefined) {
  if (!request) return null;
  const reviewerRef = request.reviewedBy as unknown as
    | { _id?: Types.ObjectId; name?: string; email?: string }
    | null
    | undefined;
  const reviewer =
    reviewerRef && typeof reviewerRef === "object" && "name" in reviewerRef && reviewerRef._id
      ? {
          _id: String(reviewerRef._id),
          name: reviewerRef.name ?? "",
          email: reviewerRef.email ?? "",
        }
      : null;
  return {
    _id: String(request._id),
    status: request.status,
    registrationNumber: request.registrationNumber,
    documents: request.documents ?? [],
    reviewNote: request.reviewNote ?? "",
    submittedAt: request.createdAt?.toISOString() ?? null,
    reviewedAt: request.reviewedAt?.toISOString() ?? null,
    reviewedBy: reviewer,
  };
}

/**
 * Admin verification / doctor management list.
 * `documents` are returned only here (ADMIN-only route) — never on public
 * operator endpoints.
 */
const listDoctors = async (query: AdminDoctorsQueryInput) => {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};

  if (query.operatorType) filter.operatorType = query.operatorType;
  switch (query.status) {
    case "Pending":
      filter.verificationStatus = "Pending";
      break;
    case "Approved":
      filter.verificationStatus = "Approved";
      break;
    case "Rejected":
      filter.verificationStatus = "Rejected";
      break;
    case "Suspended":
      filter.isActive = false;
      break;
    default:
      break;
  }
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { name: regex },
      { email: regex },
      { clinicName: regex },
      { specialization: regex },
      { registrationNumber: regex },
    ];
  }

  const sort: Record<string, 1 | -1> =
    query.status === "Pending" ? { createdAt: 1, _id: 1 } : { createdAt: -1, _id: 1 };
  const [operators, total] = await Promise.all([
    Operator.find(filter).sort(sort).skip(pagination.skip).limit(pagination.limit).lean() as unknown as Promise<
      OperatorLean[]
    >,
    Operator.countDocuments(filter),
  ]);

  const operatorIds = operators.map((operator) => operator._id);
  const requests = operatorIds.length
    ? ((await VerificationRequest.find({ operator: { $in: operatorIds } })
        .sort({ createdAt: -1, _id: -1 })
        .populate("reviewedBy", "name email")
        .lean()) as unknown as VerificationRequestLean[])
    : [];

  const latestByOperator = new Map<string, VerificationRequestLean>();
  for (const request of requests) {
    const key = String(request.operator);
    if (!latestByOperator.has(key)) latestByOperator.set(key, request);
  }

  const items = operators.map((operator) => {
    const request = latestByOperator.get(String(operator._id));
    const documents =
      request?.documents && request.documents.length > 0
        ? request.documents
        : operator.verificationDocument
          ? [operator.verificationDocument]
          : [];
    return {
      _id: String(operator._id),
      userId: String(operator.userId),
      operatorType: operator.operatorType,
      name: operator.name,
      email: operator.email,
      phone: operator.phone,
      profileImage: operator.profileImage ?? "",
      city: operator.city,
      country: operator.country,
      department: operator.department ? String(operator.department) : null,
      specialization: operator.specialization ?? "",
      experience: operator.experience ?? null,
      consultationFee: operator.consultationFee ?? null,
      clinicName: operator.clinicName ?? "",
      registrationNumber: request?.registrationNumber || operator.registrationNumber || "",
      verificationStatus: operator.verificationStatus ?? "Pending",
      isVerified: Boolean(operator.isVerified),
      isActive: operator.isActive !== false,
      rejectionReason: operator.rejectionReason ?? "",
      ratingAverage: operator.ratingAverage ?? 0,
      ratingCount: operator.ratingCount ?? 0,
      documents,
      verificationRequest: serializeVerificationRequest(request),
      createdAt: operator.createdAt?.toISOString() ?? null,
      updatedAt: operator.updatedAt?.toISOString() ?? null,
    };
  });

  return { items, meta: buildMeta(total, pagination) };
};

const pendingDoctors = async (query: PendingDoctorsQueryInput) =>
  listDoctors({ ...query, status: "Pending" });

const reviewDoctor = async (actor: AuthContext, operatorId: string, payload: VerifyDoctorInput) => {
  const operator = (await Operator.findById(operatorId).lean()) as unknown as OperatorLean | null;
  if (!operator) throw AppError.notFound("Doctor profile not found.", "OPERATOR_NOT_FOUND");

  // An administrator can never approve, reject or revoke their own application.
  if (String(operator.userId) === String(actor.userId)) {
    throw AppError.forbidden("You cannot review your own verification application.", "SELF_REVIEW_FORBIDDEN");
  }

  const latestRequest = await VerificationRequest.findOne({ operator: operator._id }).sort({
    createdAt: -1,
    _id: -1,
  });

  const reason = payload.reason?.trim() ?? "";

  if (payload.decision === "Pending") {
    await OperatorService.setVerificationState(operatorId, {
      verificationStatus: "Pending",
      rejectionReason: reason,
    });
    if (latestRequest) {
      latestRequest.status = "Pending";
      latestRequest.reviewedBy = actor.userId;
      latestRequest.reviewedAt = new Date();
      latestRequest.reviewNote = reason || "Verification badge revoked by an administrator.";
      await latestRequest.save();
    }
    await notifyOwner(
      operator,
      "Verification badge updated",
      "Your verification badge was revoked. Please contact support for details.",
      { operatorId },
    );
    await recordAudit(actor, "VERIFICATION_RESET", "OPERATOR", operator._id, `Revoked verification for ${operator.name}`, {
      reason,
    });
    return { _id: operatorId, verificationStatus: "Pending", isVerified: false };
  }

  if (payload.decision === "Rejected" && !reason) {
    throw AppError.badRequest("REASON_REQUIRED", "A reason is required when rejecting an application.");
  }

  await OperatorService.setVerificationState(operatorId, {
    verificationStatus: payload.decision,
    rejectionReason: payload.decision === "Rejected" ? reason : "",
  });

  if (latestRequest) {
    if (latestRequest.status === "Pending") {
      latestRequest.status = payload.decision;
      latestRequest.reviewedBy = actor.userId;
      latestRequest.reviewedAt = new Date();
      latestRequest.reviewNote = reason;
      await latestRequest.save();
    } else if (payload.decision === "Approved" && latestRequest.status === "Rejected") {
      // Re-approval after an earlier rejection keeps the reviewer/timestamp fresh.
      latestRequest.status = "Approved";
      latestRequest.reviewedBy = actor.userId;
      latestRequest.reviewedAt = new Date();
      latestRequest.reviewNote = reason || "Approved after re-review.";
      await latestRequest.save();
    }
  }

  await notifyOwner(
    operator,
    payload.decision === "Approved" ? "Verification approved" : "Verification rejected",
    payload.decision === "Approved"
      ? "Your operator profile is now verified and publicly visible."
      : `Your verification was rejected. ${reason}`.trim(),
    { operatorId },
  );

  await recordAudit(
    actor,
    payload.decision === "Approved" ? "VERIFICATION_APPROVED" : "VERIFICATION_REJECTED",
    "OPERATOR",
    operator._id,
    `${payload.decision === "Approved" ? "Approved" : "Rejected"} ${operator.name}`,
    { decision: payload.decision, reason },
  );

  return {
    _id: operatorId,
    verificationStatus: payload.decision,
    isVerified: payload.decision === "Approved",
    rejectionReason: payload.decision === "Rejected" ? reason : "",
  };
};

const setDoctorStatus = async (actor: AuthContext, operatorId: string, isActive: boolean) => {
  const operator = (await Operator.findById(operatorId).lean()) as unknown as OperatorLean | null;
  if (!operator) throw AppError.notFound("Doctor profile not found.", "OPERATOR_NOT_FOUND");
  if (String(operator.userId) === String(actor.userId)) {
    throw AppError.forbidden("You cannot change your own account status.", "SELF_STATUS_CHANGE");
  }

  const updated = await OperatorService.setActive(operatorId, isActive);
  await notifyOwner(
    operator,
    isActive ? "Account reactivated" : "Account suspended",
    isActive
      ? "Your operator account has been reactivated and can receive bookings again."
      : "Your operator account has been suspended. Existing appointments are not removed.",
    { operatorId },
  );
  await recordAudit(
    actor,
    isActive ? "OPERATOR_REACTIVATED" : "OPERATOR_SUSPENDED",
    "OPERATOR",
    operator._id,
    `${isActive ? "Reactivated" : "Suspended"} ${operator.name}`,
    { isActive },
  );

  return { _id: operatorId, isActive: updated?.isActive ?? isActive };
};

const setUserRole = async (actor: AuthContext, userId: string, role: Role) => {
  if (String(actor.userId) === String(userId)) {
    throw AppError.forbidden("You cannot change your own role.", "SELF_ROLE_CHANGE");
  }
  if (!Types.ObjectId.isValid(userId)) {
    throw AppError.badRequest("INVALID_REFERENCE", "A referenced identifier is not valid.");
  }
  const target = await User.findById(userId).lean();
  if (!target) throw AppError.notFound("User not found.", "USER_NOT_FOUND");

  const previousRole = target.role;
  if (previousRole === role) {
    return { _id: userId, name: target.name, email: target.email, role };
  }

  const updated = await UserService.setRole(userId, role);
  await recordAudit(
    actor,
    "USER_ROLE_CHANGED",
    "USER",
    target._id,
    `Changed ${target.email} from ${previousRole} to ${role}`,
    { email: target.email, from: previousRole, to: role },
  );

  return { _id: userId, name: updated.name, email: updated.email, role: updated.role };
};

const listUsers = async (query: Parameters<typeof UserService.listUsers>[0]) => {
  const { items, meta } = await UserService.listUsers(query);
  return { items, meta };
};

const listTransactions = async (query: PaymentQueryInput) => PaymentService.listAll(query);

const getAnalytics = async () => AnalyticsService.forAdmin();

const listAuditLogs = async (query: AuditLogQueryInput) => {
  const pagination = parsePagination(query);
  const filter = query.action ? { action: query.action } : {};
  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate("actor", "name email role")
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const listAppointments = async (query: AdminAppointmentsQueryInput) => {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    filter.date = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  }
  const [items, total] = await Promise.all([
    Appointment.find(filter)
      .populate("patient", "name email image phone")
      .populate("operator", "name specialization operatorType city clinicName profileImage")
      .sort({ date: -1, startTime: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Appointment.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

export const AdminService = {
  listDoctors,
  pendingDoctors,
  reviewDoctor,
  setDoctorStatus,
  setUserRole,
  listUsers,
  listTransactions,
  getAnalytics,
  listAuditLogs,
  listAppointments,
};
