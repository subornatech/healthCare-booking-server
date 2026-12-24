import { Appointment } from "../appointment/appointment.model.js";
import { Department } from "../department/department.model.js";
import { Operator } from "../operator/operator.model.js";
import { Review } from "../review/review.model.js";
import type { PublicStatistics } from "./statistics.interface.js";

type RatingRow = {
  averageRating: number;
  reviewCount: number;
  satisfiedCount: number;
};

/** All figures are live database counts — never hard-coded marketing numbers. */
const getPublic = async (): Promise<PublicStatistics> => {
  const [consultations, verifiedDoctors, clinics, departments, ratings] = await Promise.all([
    Appointment.countDocuments({ status: "Completed" }),
    Operator.countDocuments({ operatorType: "Doctor", isVerified: true, isActive: true }),
    Operator.countDocuments({ operatorType: "Clinic", isVerified: true, isActive: true }),
    Department.countDocuments({ isActive: true }),
    Review.aggregate<RatingRow>([
      {
        $group: {
          _id: null,
          averageRating: { $avg: "$rating" },
          reviewCount: { $sum: 1 },
          satisfiedCount: { $sum: { $cond: [{ $gte: ["$rating", 4] }, 1, 0] } },
        },
      },
      { $project: { _id: 0, averageRating: 1, reviewCount: 1, satisfiedCount: 1 } },
    ]),
  ]);

  const rating = ratings[0];
  const reviewCount = rating?.reviewCount ?? 0;

  return {
    consultations,
    verifiedDoctors,
    clinics,
    departments,
    averageRating: rating ? Math.round(rating.averageRating * 10) / 10 : 0,
    satisfactionRate:
      reviewCount > 0 ? Math.round(((rating?.satisfiedCount ?? 0) / reviewCount) * 100) : 0,
    reviewCount,
  };
};

export const StatisticsService = { getPublic };
