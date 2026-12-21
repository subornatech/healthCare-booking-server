import type { AuthContext } from "../../middlewares/auth";
import { AppError } from "../../errors/app-error";
import { buildMeta, parsePagination } from "../../shared/pagination";
import { Appointment } from "../appointment/appointment.model";
import { NotificationService } from "../notification/notification.service";
import { Operator } from "../operator/operator.model";
import { OperatorService } from "../operator/operator.service";
import { Review } from "./review.model";
import type { CreateReviewInput, ReviewQueryInput } from "./review.schema";

const create = async (actor: AuthContext, payload: CreateReviewInput) => {
  const appointment = await Appointment.findById(payload.appointmentId);
  if (!appointment) throw AppError.notFound("Appointment not found.", "APPOINTMENT_NOT_FOUND");
  if (String(appointment.patient) !== String(actor.userId)) {
    throw AppError.forbidden("Only the patient can review this appointment.");
  }
  if (appointment.status !== "Completed") {
    throw AppError.conflict("APPOINTMENT_NOT_COMPLETED", "Only completed appointments can be reviewed.");
  }
  if (await Review.exists({ appointment: appointment._id })) {
    throw AppError.conflict("REVIEW_EXISTS", "This appointment has already been reviewed.");
  }

  const review = await Review.create({
    appointment: appointment._id,
    patient: actor.userId,
    operator: appointment.operator,
    rating: payload.rating,
    comment: payload.comment ?? "",
  });
  await OperatorService.applyRating(appointment.operator, null, payload.rating);
  // Resolve the operator's owning user for the notification (server-side).
  const owner = await Operator.findById(appointment.operator).select("userId").lean();
  if (owner) {
    try {
      await NotificationService.create({
        recipient: String(owner.userId),
        type: "SYSTEM",
        title: "New patient rating",
        message: `A patient rated your consultation ${payload.rating} out of 5.`,
        data: { reviewId: String(review._id) },
      });
    } catch {
      // Notification failures never roll back a review.
    }
  }
  return review;
};

const list = async (query: ReviewQueryInput) => {
  const pagination = parsePagination(query);
  const filter = query.operatorId ? { operator: query.operatorId } : {};
  const [items, total] = await Promise.all([
    Review.find(filter).populate("patient", "name image").sort({ createdAt: -1, _id: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    Review.countDocuments(filter),
  ]);
  return { items, meta: buildMeta(total, pagination) };
};

const mine = async (actor: AuthContext) => Review.find({ patient: actor.userId }).sort({ createdAt: -1 }).lean();

export const ReviewService = { create, list, mine };
