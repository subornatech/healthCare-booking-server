import { Types, type QueryFilter } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { AppError } from "../../errors/app-error.js";
import { logger } from "../../shared/logger.js";
import { buildMeta, parsePagination } from "../../shared/pagination.js";
import { AuditLog } from "../admin/admin.model.js";
import { Appointment } from "../appointment/appointment.model.js";
import { NotificationService } from "../notification/notification.service.js";
import { Operator } from "../operator/operator.model.js";
import { OperatorService } from "../operator/operator.service.js";
import type { IReview } from "./review.interface.js";
import { Review } from "./review.model.js";
import type {
  AdminReviewQueryInput,
  CreateReviewInput,
  ModerateReviewInput,
  MyReviewQueryInput,
  OperatorReviewQueryInput,
  ReportReviewInput,
  ReviewQueryInput,
  UpdateReviewInput,
} from "./review.schema.js";

const log = logger.child("review");

type ReviewFilter = QueryFilter<IReview>;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function roundTwo(value: number | null | undefined): number {
  if (typeof value !== "number" || Number.isNaN(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Recompute an operator's exact average rating and visible review count using
 * MongoDB aggregation so edits, deletes, hiding, and restorations never drift.
 */
async function recalculateOperatorRating(operatorId: Types.ObjectId | string) {
  const opId = typeof operatorId === "string" ? new Types.ObjectId(operatorId) : operatorId;
  const [agg] = await Review.aggregate<{ avg: number; count: number }>([
    { $match: { operator: opId, status: { $ne: "hidden" } } },
    {
      $group: {
        _id: "$operator",
        avg: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
  ]);

  const ratingCount = agg?.count ?? 0;
  const ratingAverage = ratingCount > 0 ? roundTwo(agg.avg) : 0;

  await Operator.findByIdAndUpdate(opId, {
    $set: { ratingCount, ratingAverage },
  });

  return { ratingAverage, ratingCount };
}

/** Aggregate rating summary (average, total, star distribution, category averages). */
async function buildRatingSummary(operatorId: Types.ObjectId, matchFilter: Record<string, unknown>) {
  const [stats, distributionRows] = await Promise.all([
    Review.aggregate<{
      avgRating: number;
      totalReviews: number;
      avgCommunication: number | null;
      avgProfessionalism: number | null;
      avgWaitingTime: number | null;
      avgConsultationExperience: number | null;
    }>([
      { $match: { operator: operatorId, ...matchFilter } },
      {
        $group: {
          _id: null,
          avgRating: { $avg: "$rating" },
          totalReviews: { $sum: 1 },
          avgCommunication: { $avg: "$categories.communication" },
          avgProfessionalism: { $avg: "$categories.professionalism" },
          avgWaitingTime: { $avg: "$categories.waitingTime" },
          avgConsultationExperience: { $avg: "$categories.consultationExperience" },
        },
      },
    ]),
    Review.aggregate<{ _id: number; count: number }>([
      { $match: { operator: operatorId, ...matchFilter } },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
  ]);

  const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  for (const row of distributionRows) {
    if (row._id >= 1 && row._id <= 5) {
      distribution[String(row._id)] = row.count;
    }
  }

  const row = stats[0];
  return {
    averageRating: row ? roundTwo(row.avgRating) : 0,
    totalReviews: row?.totalReviews ?? 0,
    distribution,
    categoryAverages: {
      communication: row?.avgCommunication != null ? roundTwo(row.avgCommunication) : null,
      professionalism: row?.avgProfessionalism != null ? roundTwo(row.avgProfessionalism) : null,
      waitingTime: row?.avgWaitingTime != null ? roundTwo(row.avgWaitingTime) : null,
      consultationExperience:
        row?.avgConsultationExperience != null ? roundTwo(row.avgConsultationExperience) : null,
    },
  };
}

function getSort(sortBy?: "newest" | "highest" | "lowest"): Record<string, 1 | -1> {
  if (sortBy === "highest") return { rating: -1, createdAt: -1, _id: 1 };
  if (sortBy === "lowest") return { rating: 1, createdAt: -1, _id: 1 };
  return { createdAt: -1, _id: 1 };
}

function stripEmptyCategories(categories?: CreateReviewInput["categories"]) {
  if (!categories) return undefined;
  const cleaned: Record<string, number> = {};
  for (const key of ["communication", "professionalism", "waitingTime", "consultationExperience"] as const) {
    const val = categories[key];
    if (typeof val === "number") cleaned[key] = val;
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

const create = async (actor: AuthContext, payload: CreateReviewInput) => {
  if (actor.role !== "USER") {
    throw AppError.forbidden("Only patients can submit reviews.");
  }

  const appointment = await Appointment.findById(payload.appointmentId);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (String(appointment.patient) !== String(actor.userId)) {
    throw AppError.forbidden("You can only review your own appointments.");
  }
  if (payload.operatorId && String(appointment.operator) !== String(payload.operatorId)) {
    throw AppError.badRequest(
      "OPERATOR_MISMATCH",
      "The specified doctor or clinic does not match this appointment.",
    );
  }
  if (appointment.status !== "Completed") {
    throw AppError.conflict(
      "APPOINTMENT_NOT_COMPLETED",
      "Only completed appointments can be reviewed.",
    );
  }
  if (await Review.exists({ appointment: appointment._id })) {
    throw AppError.conflict("REVIEW_EXISTS", "This appointment has already been reviewed.");
  }

  const categories = stripEmptyCategories(payload.categories);

  let review;
  try {
    review = await Review.create({
      appointment: appointment._id,
      patient: actor.userId,
      operator: appointment.operator,
      rating: payload.rating,
      title: payload.title ?? "",
      comment: payload.comment,
      ...(categories ? { categories } : {}),
      status: "visible",
    });
  } catch (err: unknown) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      throw AppError.conflict("REVIEW_EXISTS", "This appointment has already been reviewed.");
    }
    throw err;
  }

  await recalculateOperatorRating(appointment.operator);

  // Resolve the operator's owning user for the notification (server-side).
  const owner = await Operator.findById(appointment.operator).select("userId").lean();
  if (owner) {
    try {
      await NotificationService.create({
        recipient: String(owner.userId),
        type: "SYSTEM",
        title: "New patient review",
        message: `A patient rated your consultation ${payload.rating} out of 5.`,
        data: { reviewId: String(review._id) },
      });
    } catch {
      // Notification failures never roll back a review.
    }
  }

  return Review.findById(review._id)
    .populate("patient", "name image")
    .populate("operator", "name operatorType specialization clinicName profileImage")
    .populate("appointment", "date startTime endTime mode status")
    .lean();
};

const list = async (query: ReviewQueryInput) => {
  const pagination = parsePagination(query);
  const filter: ReviewFilter = { status: { $ne: "hidden" } };
  if (query.operatorId) filter.operator = new Types.ObjectId(query.operatorId);
  if (query.rating) filter.rating = query.rating;

  const [items, total] = await Promise.all([
    Review.find(filter)
      .populate("patient", "name image")
      .populate("operator", "name operatorType specialization clinicName profileImage")
      .sort({ createdAt: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Review.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const listByOperator = async (operatorId: string, query: OperatorReviewQueryInput) => {
  if (!Types.ObjectId.isValid(operatorId)) {
    throw AppError.notFound("Doctor or clinic not found.", "OPERATOR_NOT_FOUND");
  }
  const opId = new Types.ObjectId(operatorId);
  const pagination = parsePagination(query);

  const basePublicFilter: ReviewFilter = { operator: opId, status: { $ne: "hidden" } };
  const listFilter: ReviewFilter = {
    ...basePublicFilter,
    ...(query.rating ? { rating: query.rating } : {}),
  };

  const [items, total, summary] = await Promise.all([
    Review.find(listFilter)
      .populate("patient", "name image")
      .sort(getSort(query.sortBy))
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Review.countDocuments(listFilter),
    buildRatingSummary(opId, { status: { $ne: "hidden" } }),
  ]);

  return { items, summary, meta: buildMeta(total, pagination) };
};

/** Operator dashboard: strictly scoped to the authenticated operator's own profile. */
const listForOwnOperator = async (actor: AuthContext, query: OperatorReviewQueryInput) => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const opId = new Types.ObjectId(String(operator._id));
  const pagination = parsePagination(query);

  const listFilter: ReviewFilter = {
    operator: opId,
    status: { $ne: "hidden" },
    ...(query.rating ? { rating: query.rating } : {}),
  };

  const [items, total, summary] = await Promise.all([
    Review.find(listFilter)
      .populate("patient", "name image")
      .populate("appointment", "date startTime endTime mode")
      .sort(getSort(query.sortBy))
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Review.countDocuments(listFilter),
    buildRatingSummary(opId, { status: { $ne: "hidden" } }),
  ]);

  return { items, summary, meta: buildMeta(total, pagination) };
};

const mine = async (actor: AuthContext, query: MyReviewQueryInput = {}) => {
  const pagination = parsePagination(query);
  const filter: ReviewFilter = { patient: actor.userId };
  const [items, total] = await Promise.all([
    Review.find(filter)
      .populate("operator", "name operatorType specialization clinicName profileImage")
      .populate("appointment", "date startTime endTime mode status")
      .sort({ createdAt: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Review.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const update = async (actor: AuthContext, reviewId: string, payload: UpdateReviewInput) => {
  if (actor.role !== "USER") {
    throw AppError.forbidden("Only patients can edit their reviews.");
  }
  const review = await Review.findById(reviewId);
  if (!review) throw AppError.notFound("Review not found.", "REVIEW_NOT_FOUND");
  if (String(review.patient) !== String(actor.userId)) {
    throw AppError.forbidden("You can only edit your own reviews.");
  }

  if (payload.rating !== undefined) review.rating = payload.rating;
  if (payload.title !== undefined) review.title = payload.title;
  if (payload.comment !== undefined) review.comment = payload.comment;
  if (payload.categories !== undefined) {
    const categories = stripEmptyCategories(payload.categories);
    review.categories = categories;
  }

  await review.save();
  await recalculateOperatorRating(review.operator);

  return Review.findById(review._id)
    .populate("operator", "name operatorType specialization clinicName profileImage")
    .populate("appointment", "date startTime endTime mode status")
    .lean();
};

const remove = async (actor: AuthContext, reviewId: string) => {
  if (actor.role !== "USER") {
    throw AppError.forbidden("Only patients can delete their reviews.");
  }
  const review = await Review.findById(reviewId);
  if (!review) throw AppError.notFound("Review not found.", "REVIEW_NOT_FOUND");
  if (String(review.patient) !== String(actor.userId)) {
    throw AppError.forbidden("You can only delete your own reviews.");
  }

  const operatorId = review.operator;
  await Review.deleteOne({ _id: review._id });
  await recalculateOperatorRating(operatorId);

  return { deleted: true, _id: String(review._id) };
};

const report = async (actor: AuthContext, reviewId: string, payload: ReportReviewInput) => {
  const review = await Review.findById(reviewId);
  if (!review) throw AppError.notFound("Review not found.", "REVIEW_NOT_FOUND");
  if (review.status === "hidden") {
    throw AppError.conflict("REVIEW_ALREADY_HIDDEN", "This review is already hidden by moderation.");
  }

  review.status = "reported";
  review.reportReason = payload.reason;
  review.reportedBy = actor.userId;
  review.reportedAt = new Date();
  await review.save();

  return {
    _id: String(review._id),
    status: review.status,
    reportedAt: review.reportedAt,
  };
};

/** Public homepage slider: recent, high-rated visible reviews that include a comment. */
const featured = async (limit = 6) =>
  Review.find({ status: { $ne: "hidden" }, rating: { $gte: 4 }, comment: { $ne: "" } })
    .populate("patient", "name image")
    .populate("operator", "name specialization profileImage operatorType")
    .sort({ createdAt: -1, _id: 1 })
    .limit(limit)
    .lean();

const adminList = async (query: AdminReviewQueryInput) => {
  const pagination = parsePagination(query);
  const filter: ReviewFilter = {};
  if (query.status) filter.status = query.status;
  if (query.rating) filter.rating = query.rating;
  if (query.operatorId) filter.operator = new Types.ObjectId(query.operatorId);
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search.trim()), "i");
    filter.$or = [{ title: pattern }, { comment: pattern }, { reportReason: pattern }];
  }

  const [items, total, countRows] = await Promise.all([
    Review.find(filter)
      .populate("patient", "name email image")
      .populate("operator", "name operatorType specialization clinicName profileImage")
      .populate("moderatedBy", "name email")
      .populate("reportedBy", "name email")
      .sort({ createdAt: -1, _id: 1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean(),
    Review.countDocuments(filter),
    Review.aggregate<{ _id: string; count: number }>([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const counts = { all: 0, visible: 0, hidden: 0, reported: 0 };
  for (const row of countRows) {
    if (row._id === "visible" || row._id === "hidden" || row._id === "reported") {
      counts[row._id] = row.count;
      counts.all += row.count;
    }
  }

  return { items, counts, meta: buildMeta(total, pagination) };
};

const adminModerate = async (actor: AuthContext, reviewId: string, payload: ModerateReviewInput) => {
  const review = await Review.findById(reviewId);
  if (!review) throw AppError.notFound("Review not found.", "REVIEW_NOT_FOUND");

  const previousStatus = review.status;
  review.status = payload.status;
  review.moderatedBy = actor.userId;
  review.moderatedAt = new Date();
  if (payload.moderationNote !== undefined) {
    review.moderationNote = payload.moderationNote;
  }
  await review.save();
  await recalculateOperatorRating(review.operator);

  try {
    await AuditLog.create({
      actor: actor.userId,
      action: "REVIEW_MODERATED",
      targetType: "REVIEW",
      targetId: review._id,
      summary: `Moderated review from ${previousStatus} to ${payload.status}.`,
      metadata: {
        previousStatus,
        newStatus: payload.status,
        moderationNote: payload.moderationNote ?? "",
      },
    });
  } catch (error) {
    log.error("Failed to write review moderation audit log", { error: String(error) });
  }

  return Review.findById(review._id)
    .populate("patient", "name email image")
    .populate("operator", "name operatorType specialization clinicName profileImage")
    .populate("moderatedBy", "name email")
    .populate("reportedBy", "name email")
    .lean();
};

const adminDelete = async (actor: AuthContext, reviewId: string) => {
  const review = await Review.findById(reviewId);
  if (!review) throw AppError.notFound("Review not found.", "REVIEW_NOT_FOUND");

  const operatorId = review.operator;
  const targetId = review._id;
  await Review.deleteOne({ _id: targetId });
  await recalculateOperatorRating(operatorId);

  try {
    await AuditLog.create({
      actor: actor.userId,
      action: "REVIEW_DELETED",
      targetType: "REVIEW",
      targetId,
      summary: `Deleted patient review (rating ${review.rating}/5).`,
      metadata: { operatorId: String(operatorId), rating: review.rating },
    });
  } catch (error) {
    log.error("Failed to write review deletion audit log", { error: String(error) });
  }

  return { deleted: true, _id: String(targetId) };
};

export const ReviewService = {
  create,
  list,
  listByOperator,
  listForOwnOperator,
  mine,
  update,
  remove,
  report,
  featured,
  adminList,
  adminModerate,
  adminDelete,
  recalculateOperatorRating,
};
