import { randomInt } from "node:crypto";
import mongoose, { Types } from "mongoose";
import { APIError } from "better-auth/api";

import { auth } from "../../config/auth.js";
import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { logger } from "../../shared/logger.js";
import { PASSWORD_POLICY_MESSAGE, isStrongEnough } from "../../shared/password.js";
import { AnalyticsService } from "../analytics/analytics.service.js";
import { Appointment } from "../appointment/appointment.model.js";
import { Branch } from "../branch/branch.model.js";
import { Department } from "../department/department.model.js";
import { NotificationService } from "../notification/notification.service.js";
import type { IOperator } from "../operator/operator.interface.js";
import { Operator } from "../operator/operator.model.js";
import type { CreateOperatorInput } from "../operator/operator.schema.js";
import { OperatorService } from "../operator/operator.service.js";
import { PaymentService } from "../payment/payment.service.js";
import type { PaymentQueryInput } from "../payment/payment.schema.js";
import { Review } from "../review/review.model.js";
import { Slot } from "../slot/slot.model.js";
import { User } from "../user/user.model.js";
import type { Role } from "../user/user.interface.js";
import { UserService } from "../user/user.service.js";
import type { IVerificationRequest } from "../verification/verification.interface.js";
import { VerificationRequest } from "../verification/verification.model.js";
import { SavedSpecialist } from "../wishlist/wishlist.model.js";
import type { AuditAction, AuditTargetType } from "./admin.interface.js";
import { AuditLog } from "./admin.model.js";
import type {
  AdminAppointmentsQueryInput,
  AdminCreateOperatorInput,
  AdminCreateOrganizationInput,
  AdminDoctorsQueryInput,
  AdminOperatorsQueryInput,
  AdminOrganizationsQueryInput,
  AdminUpdateOperatorInput,
  AdminUpdateOrganizationInput,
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

/* ── Admin-managed operator accounts ────────────────────────────────── */

type OperatorAccountLean = {
  _id: Types.ObjectId;
  name?: string;
  email?: string;
  role?: Role;
  image?: string;
  createdAt?: Date;
};

const OPERATOR_PROFILE_FIELDS = [
  "name", "phone", "profileImage", "bio", "address", "city", "country", "department",
  "specialization", "qualification", "experience", "consultationFee", "clinicName",
  "services", "modes", "openHours", "closeHours",
] as const;

/** Cryptographically secure temporary password that always satisfies the policy. */
function generateTemporaryPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const pick = (set: string) => set[randomInt(set.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(upper), pick(lower)];
  const pool = upper + lower + digits;
  while (chars.length < 14) chars.push(pick(pool));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function serializeAdminOperator(operator: OperatorLean, account?: OperatorAccountLean | null) {
  const rawDepartment = operator.department as unknown;
  const department =
    rawDepartment && typeof rawDepartment === "object" && "name" in (rawDepartment as Record<string, unknown>)
      ? {
          _id: String((rawDepartment as { _id?: unknown })._id ?? ""),
          name: String((rawDepartment as { name?: unknown }).name ?? ""),
          slug: String((rawDepartment as { slug?: unknown }).slug ?? ""),
        }
      : rawDepartment
        ? String(rawDepartment)
        : null;

  return {
    _id: String(operator._id),
    userId: String(operator.userId),
    operatorType: operator.operatorType,
    name: operator.name,
    email: operator.email,
    phone: operator.phone,
    profileImage: operator.profileImage ?? "",
    bio: operator.bio ?? "",
    address: operator.address ?? "",
    city: operator.city,
    country: operator.country,
    department,
    specialization: operator.specialization ?? "",
    qualification: operator.qualification ?? "",
    experience: operator.experience ?? null,
    consultationFee: operator.consultationFee ?? null,
    clinicName: operator.clinicName ?? "",
    services: operator.services ?? [],
    modes: operator.modes ?? [],
    openHours: operator.openHours ?? "",
    closeHours: operator.closeHours ?? "",
    verificationStatus: operator.verificationStatus ?? "Pending",
    isVerified: Boolean(operator.isVerified),
    isActive: operator.isActive !== false,
    ratingAverage: operator.ratingAverage ?? 0,
    ratingCount: operator.ratingCount ?? 0,
    createdAt: operator.createdAt?.toISOString() ?? null,
    updatedAt: operator.updatedAt?.toISOString() ?? null,
    account: account
      ? {
          _id: String(account._id),
          name: account.name ?? "",
          email: account.email ?? "",
          role: account.role ?? "USER",
          image: account.image ?? "",
          createdAt: account.createdAt?.toISOString() ?? null,
        }
      : null,
  };
}

/** Remove the Better Auth user, its sessions/accounts and any leftover operator profile. */
async function deleteAuthAccount(userId: Types.ObjectId | string) {
  const objectId = new Types.ObjectId(String(userId));
  const variants = [objectId, String(objectId)];
  const db = mongoose.connection.db;
  if (db) {
    await Promise.all([
      db.collection("session").deleteMany({ userId: { $in: variants } }),
      db.collection("account").deleteMany({ userId: { $in: variants } }),
    ]);
  }
  await Operator.deleteMany({ userId: objectId });
  await User.deleteMany({ _id: { $in: variants } });
}

function toAccountCreateError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof APIError) {
    const body = error.body as { message?: string } | undefined;
    const message = body?.message ?? error.message ?? "The sign-in account could not be created.";
    if (/already exists|duplicate/i.test(message)) {
      return AppError.conflict("EMAIL_IN_USE", "An account with that email already exists.");
    }
    return AppError.badRequest("ACCOUNT_CREATE_FAILED", message);
  }
  const message = error instanceof Error ? error.message : String(error);
  if (/duplicate key/i.test(message)) {
    return AppError.conflict("OPERATOR_EXISTS", "An account with that email or phone already exists.");
  }
  return AppError.internal("We could not create the operator account. Nothing was saved.", error);
}

/**
 * Admin-only Operator account creation.
 *
 * 1. Duplicate email/phone checks run before any write.
 * 2. Better Auth creates the credential record (bcrypt-hashed password).
 * 3. The OPERATOR role is assigned server-side from the admin's session.
 * 4. The Operator profile is linked to that auth user.
 * 5. Any failure after step 2 rolls the auth account back — no orphans.
 *
 * A generated temporary password is returned exactly once (never stored in
 * plaintext, never logged). If the admin supplied one, `temporaryPassword` is null.
 */
const createOperatorAccount = async (actor: AuthContext, payload: AdminCreateOperatorInput) => {
  const email = payload.email.trim().toLowerCase();
  const phone = payload.phone.trim();

  const [existingUser, existingPhone] = await Promise.all([
    User.findOne({ email }).select("_id").lean(),
    Operator.findOne({ phone }).select("_id").lean(),
  ]);
  if (existingUser) throw AppError.conflict("EMAIL_IN_USE", "An account with that email already exists.");
  if (existingPhone) throw AppError.conflict("PHONE_IN_USE", "An operator with that phone number already exists.");

  const generated = !payload.password;
  const password = payload.password ?? generateTemporaryPassword();
  if (!isStrongEnough(password)) {
    throw AppError.badRequest("WEAK_PASSWORD", PASSWORD_POLICY_MESSAGE);
  }

  // Only an account created by THIS request is ever rolled back. A failed
  // sign-up (e.g. a duplicate-email race) must never delete another user.
  let createdUserId: Types.ObjectId | null = null;
  try {
    const { password: _password, ...profile } = payload;
    const signedUp = await auth.api.signUpEmail({
      body: { name: payload.name, email, password },
    });
    createdUserId = new Types.ObjectId(String(signedUp.user.id));

    // The role is assigned by the server — never read from client input.
    await User.updateOne({ _id: createdUserId }, { $set: { role: "OPERATOR" } });
    const operator = await OperatorService.createOperator(createdUserId, {
      ...profile,
      email,
      phone,
      country: payload.country ?? "Bangladesh",
    } as unknown as CreateOperatorInput);

    await recordAudit(
      actor,
      "OPERATOR_CREATED",
      "OPERATOR",
      operator._id as Types.ObjectId,
      `Created operator account for ${operator.name}`,
      { email, operatorType: operator.operatorType },
    );

    const account = (await User.findById(createdUserId)
      .select("name email role image createdAt")
      .lean()) as unknown as OperatorAccountLean | null;

    return {
      operator: serializeAdminOperator(operator.toObject() as unknown as OperatorLean, account),
      temporaryPassword: generated ? password : null,
    };
  } catch (error) {
    if (createdUserId) await deleteAuthAccount(createdUserId);
    throw toAccountCreateError(error);
  }
};

const listOperators = async (query: AdminOperatorsQueryInput) => {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (query.operatorType) filter.operatorType = query.operatorType;
  if (query.status === "active") filter.isActive = true;
  if (query.status === "inactive") filter.isActive = false;
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { name: regex },
      { email: regex },
      { phone: regex },
      { clinicName: regex },
      { specialization: regex },
    ];
  }

  const [operators, total] = await Promise.all([
    Operator.find(filter)
      .select("-verificationDocument")
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean() as unknown as Promise<OperatorLean[]>,
    Operator.countDocuments(filter),
  ]);

  const userIds = operators.map((operator) => operator.userId).filter(Boolean);
  const accounts = userIds.length
    ? ((await User.find({ _id: { $in: userIds } })
        .select("name email role image createdAt")
        .lean()) as unknown as OperatorAccountLean[])
    : [];
  const accountByUser = new Map(accounts.map((account) => [String(account._id), account]));

  return {
    items: operators.map((operator) =>
      serializeAdminOperator(operator, accountByUser.get(String(operator.userId)) ?? null),
    ),
    meta: buildMeta(total, pagination),
  };
};

const getOperator = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");
  const operator = (await Operator.findById(id)
    .select("-verificationDocument")
    .populate("department", "name slug")
    .lean()) as unknown as OperatorLean | null;
  if (!operator) throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");
  const account = (await User.findById(operator.userId)
    .select("name email role image createdAt")
    .lean()) as unknown as OperatorAccountLean | null;
  return serializeAdminOperator(operator, account);
};

const updateOperator = async (actor: AuthContext, id: string, payload: AdminUpdateOperatorInput) => {
  if (!Types.ObjectId.isValid(id)) throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");
  const operator = await Operator.findById(id);
  if (!operator) throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");

  if (payload.phone && payload.phone !== operator.phone) {
    const duplicate = await Operator.findOne({
      phone: payload.phone,
      _id: { $ne: operator._id },
    })
      .select("_id")
      .lean();
    if (duplicate) throw AppError.conflict("PHONE_IN_USE", "An operator with that phone number already exists.");
  }
  if (payload.department) {
    const exists = await Department.exists({ _id: payload.department });
    if (!exists) throw AppError.notFound("Department not found.", "DEPARTMENT_NOT_FOUND");
  }

  const changed: string[] = [];
  for (const field of OPERATOR_PROFILE_FIELDS) {
    const value = payload[field];
    if (value === undefined) continue;
    (operator as unknown as Record<string, unknown>)[field] = value;
    changed.push(field);
  }

  try {
    await operator.save();
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw AppError.conflict("PHONE_IN_USE", "An operator with that phone number already exists.");
    }
    throw error;
  }

  if (payload.name) {
    await User.updateOne({ _id: operator.userId }, { $set: { name: payload.name } });
  }
  if (changed.length > 0) {
    await recordAudit(
      actor,
      "OPERATOR_UPDATED",
      "OPERATOR",
      operator._id as Types.ObjectId,
      `Updated operator profile for ${operator.name}`,
      { fields: changed },
    );
  }
  return getOperator(String(operator._id));
};

const deleteOperator = async (actor: AuthContext, id: string) => {
  if (!Types.ObjectId.isValid(id)) throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");
  const operator = (await Operator.findById(id)
    .select("_id userId name email")
    .lean()) as unknown as
    | (Pick<OperatorLean, "_id" | "userId" | "name" | "email">)
    | null;
  if (!operator) throw AppError.notFound("Operator not found.", "OPERATOR_NOT_FOUND");

  const [hasAppointments, hasReviews] = await Promise.all([
    Appointment.exists({ operator: operator._id }),
    Review.exists({ operator: operator._id }),
  ]);
  if (hasAppointments || hasReviews) {
    throw AppError.conflict(
      "OPERATOR_HAS_HISTORY",
      "This operator has appointment or review history and cannot be deleted. Deactivate the account instead.",
    );
  }

  await Promise.all([
    Slot.deleteMany({ operator: operator._id }),
    VerificationRequest.deleteMany({ operator: operator._id }),
    SavedSpecialist.deleteMany({ operator: operator._id }),
  ]);
  await Operator.deleteOne({ _id: operator._id });
  if (operator.userId) await deleteAuthAccount(operator.userId);

  await recordAudit(
    actor,
    "OPERATOR_DELETED",
    "OPERATOR",
    operator._id,
    `Deleted operator account for ${operator.name}`,
    { email: operator.email },
  );
  return { _id: String(operator._id), deleted: true };
};

/* ── Admin-managed Clinic & Hospital organizations (reuses Operator) ── */

function serializeOrganization(operator: OperatorLean, branchCount = 0) {
  return {
    _id: String(operator._id),
    userId: operator.userId ? String(operator.userId) : null,
    operatorType: operator.operatorType,
    organizationType: operator.organizationType === "Hospital" ? "Hospital" : "Clinic",
    name: operator.clinicName || operator.name,
    clinicName: operator.clinicName || operator.name,
    email: operator.email,
    phone: operator.phone,
    address: operator.address ?? "",
    city: operator.city,
    country: operator.country,
    description: operator.bio ?? "",
    logo: operator.profileImage ?? "",
    openHours: operator.openHours ?? "",
    closeHours: operator.closeHours ?? "",
    isActive: operator.isActive !== false,
    isVerified: Boolean(operator.isVerified),
    verificationStatus: operator.verificationStatus ?? "Pending",
    branchCount,
    createdAt: operator.createdAt?.toISOString() ?? null,
    updatedAt: operator.updatedAt?.toISOString() ?? null,
  };
}

const listOrganizations = async (query: AdminOrganizationsQueryInput) => {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = { operatorType: "Clinic" };

  if (query.organizationType === "Hospital") {
    filter.organizationType = "Hospital";
  } else if (query.organizationType === "Clinic") {
    filter.$or = [{ organizationType: "Clinic" }, { organizationType: { $exists: false } }, { organizationType: null }];
  }

  if (query.status === "active") filter.isActive = true;
  if (query.status === "inactive") filter.isActive = false;

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search.trim()), "i");
    const searchClause = [
      { clinicName: pattern },
      { name: pattern },
      { email: pattern },
      { city: pattern },
      { phone: pattern },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClause }];
      delete filter.$or;
    } else {
      filter.$or = searchClause;
    }
  }

  const [operators, total] = await Promise.all([
    Operator.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Operator.countDocuments(filter),
  ]);

  const orgIds = operators.map((op) => op._id);
  const branchCounts = orgIds.length
    ? await Branch.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { parentOperator: { $in: orgIds } } },
        { $group: { _id: "$parentOperator", count: { $sum: 1 } } },
      ])
    : [];
  const countMap = new Map(branchCounts.map((row) => [String(row._id), row.count]));

  const items = operators.map((op) =>
    serializeOrganization(op as unknown as OperatorLean, countMap.get(String(op._id)) ?? 0),
  );

  return { items, meta: buildMeta(total, pagination) };
};

const createOrganization = async (actor: AuthContext, payload: AdminCreateOrganizationInput) => {
  const result = await createOperatorAccount(actor, {
    operatorType: "Clinic",
    name: payload.name,
    clinicName: payload.name,
    email: payload.email,
    phone: payload.phone,
    address: payload.address,
    city: payload.city,
    country: payload.country,
    bio: payload.description,
    profileImage: payload.logo || undefined,
    openHours: payload.openHours,
    closeHours: payload.closeHours,
    password: payload.password,
  });

  const operatorId = (result.operator as { _id?: string })._id;
  const updated = await Operator.findByIdAndUpdate(
    operatorId,
    { $set: { organizationType: payload.organizationType } },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    throw AppError.internal("Organization was created but could not be reloaded.");
  }

  return {
    organization: serializeOrganization(updated as unknown as OperatorLean, 0),
    temporaryPassword: result.temporaryPassword,
  };
};

const getOrganization = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Organization not found.", "ORGANIZATION_NOT_FOUND");
  }
  const operator = await Operator.findOne({ _id: id, operatorType: "Clinic" }).lean();
  if (!operator) {
    throw AppError.notFound("Organization not found.", "ORGANIZATION_NOT_FOUND");
  }
  const branchCount = await Branch.countDocuments({ parentOperator: operator._id });
  return serializeOrganization(operator as unknown as OperatorLean, branchCount);
};

const updateOrganization = async (
  actor: AuthContext,
  id: string,
  payload: AdminUpdateOrganizationInput,
) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Organization not found.", "ORGANIZATION_NOT_FOUND");
  }
  const existing = await Operator.findOne({ _id: id, operatorType: "Clinic" });
  if (!existing) {
    throw AppError.notFound("Organization not found.", "ORGANIZATION_NOT_FOUND");
  }

  if (payload.organizationType !== undefined) existing.organizationType = payload.organizationType;
  if (payload.name !== undefined) {
    existing.name = payload.name;
    existing.clinicName = payload.name;
  }
  if (payload.phone !== undefined) existing.phone = payload.phone;
  if (payload.address !== undefined) existing.address = payload.address;
  if (payload.city !== undefined) existing.city = payload.city;
  if (payload.country !== undefined) existing.country = payload.country;
  if (payload.description !== undefined) existing.bio = payload.description;
  if (payload.logo !== undefined) existing.profileImage = payload.logo;
  if (payload.openHours !== undefined) existing.openHours = payload.openHours;
  if (payload.closeHours !== undefined) existing.closeHours = payload.closeHours;

  await existing.save();
  await recordAudit(
    actor,
    "OPERATOR_UPDATED",
    "OPERATOR",
    existing._id,
    `Updated organization ${existing.clinicName || existing.name}`,
    { organizationType: existing.organizationType },
  );

  const branchCount = await Branch.countDocuments({ parentOperator: existing._id });
  return serializeOrganization(existing.toObject() as unknown as OperatorLean, branchCount);
};

const setOrganizationStatus = async (actor: AuthContext, id: string, isActive: boolean) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Organization not found.", "ORGANIZATION_NOT_FOUND");
  }
  const existing = await Operator.findOne({ _id: id, operatorType: "Clinic" }).select("_id").lean();
  if (!existing) {
    throw AppError.notFound("Organization not found.", "ORGANIZATION_NOT_FOUND");
  }
  return setDoctorStatus(actor, id, isActive);
};

const listOrganizationBranches = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw AppError.notFound("Organization not found.", "ORGANIZATION_NOT_FOUND");
  }
  const existing = await Operator.findOne({ _id: id, operatorType: "Clinic" }).select("_id").lean();
  if (!existing) {
    throw AppError.notFound("Organization not found.", "ORGANIZATION_NOT_FOUND");
  }
  return Branch.find({ parentOperator: existing._id })
    .populate("departments", "name slug icon isActive")
    .sort({ createdAt: -1, _id: -1 })
    .lean();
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
  createOperatorAccount,
  listOperators,
  getOperator,
  updateOperator,
  deleteOperator,
  listOrganizations,
  createOrganization,
  getOrganization,
  updateOrganization,
  setOrganizationStatus,
  listOrganizationBranches,
};
