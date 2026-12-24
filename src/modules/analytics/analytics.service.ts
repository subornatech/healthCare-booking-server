import type { Types } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { Appointment } from "../appointment/appointment.model.js";
import { OperatorService } from "../operator/operator.service.js";
import { Payment } from "../payment/payment.model.js";
import { Review } from "../review/review.model.js";
import { User } from "../user/user.model.js";
import type { AdminAnalytics, OperatorAnalytics } from "./analytics.interface.js";
import type { AnalyticsQueryInput } from "./analytics.schema.js";

const ACTIVE = ["Confirmed", "InProgress", "Completed"] as const;

/**
 * Challenge 1 — the pipeline visibly uses $match, $group and $project.
 * Scope is always the authenticated operator; no operatorId is accepted from
 * the client.
 */
const forOperator = async (actor: AuthContext, query: AnalyticsQueryInput): Promise<OperatorAnalytics> => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const dateRange: Record<string, unknown> = {};
  if (query.from) dateRange.$gte = query.from;
  if (query.to) dateRange.$lte = query.to;

  const match: Record<string, unknown> = {
    operator: operator._id,
    status: { $in: [...ACTIVE] },
  };
  if (Object.keys(dateRange).length) match.date = dateRange;

  const monthly = await Appointment.aggregate([
    { $match: match },
    {
      $group: {
        _id: { month: { $dateToString: { format: "%Y-%m", date: "$date" } } },
        totalRevenue: { $sum: "$consultationFee" },
        appointmentCount: { $sum: 1 },
      },
    },
    { $project: { _id: 0, month: "$_id.month", totalRevenue: 1, appointmentCount: 1 } },
    { $sort: { month: 1 } },
  ]);

  const totals = await Appointment.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        totalRevenue: { $sum: "$consultationFee" },
        totalAppointments: { $sum: 1 },
        averageFee: { $avg: "$consultationFee" },
      },
    },
    { $project: { _id: 0, totalRevenue: 1, totalAppointments: 1, averageFee: 1 } },
  ]);

  const rating = await Review.aggregate([
    { $match: { operator: operator._id as Types.ObjectId } },
    { $group: { _id: null, averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } },
    { $project: { _id: 0, averageRating: 1, reviewCount: 1 } },
  ]);

  return {
    monthly,
    totals: totals[0] ?? { totalRevenue: 0, totalAppointments: 0, averageFee: 0 },
    rating: rating[0] ?? { averageRating: 0, reviewCount: 0 },
  };
};

const forAdmin = async (): Promise<AdminAnalytics> => {
  const [userStats] = await User.aggregate([
    { $group: { _id: null, totalUsers: { $sum: 1 } } },
    { $project: { _id: 0, totalUsers: 1 } },
  ]);
  const [appointmentStats] = await Appointment.aggregate([
    {
      $group: {
        _id: null,
        totalAppointments: { $sum: 1 },
        activeAppointments: {
          $sum: { $cond: [{ $in: ["$status", [...ACTIVE]] }, 1, 0] },
        },
      },
    },
    { $project: { _id: 0, totalAppointments: 1, activeAppointments: 1 } },
  ]);
  const [paymentStats] = await Payment.aggregate([
    { $match: { status: "Paid" } },
    { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
    { $project: { _id: 0, totalRevenue: 1 } },
  ]);
  const topSpecialties = await Appointment.aggregate([
    { $group: { _id: "$operator", count: { $sum: 1 } } },
    {
      $lookup: {
        from: "operators",
        localField: "_id",
        foreignField: "_id",
        as: "operator",
      },
    },
    { $project: { _id: 0, count: 1, operator: { $arrayElemAt: ["$operator", 0] } } },
    { $group: { _id: "$operator.specialization", count: { $sum: "$count" } } },
    { $project: { _id: 0, department: "$_id", count: 1 } },
    { $sort: { count: -1 } },
    { $limit: 6 },
  ]);

  return {
    totalUsers: userStats?.totalUsers ?? 0,
    totalAppointments: appointmentStats?.totalAppointments ?? 0,
    activeAppointments: appointmentStats?.activeAppointments ?? 0,
    totalRevenue: paymentStats?.totalRevenue ?? 0,
    topSpecialties,
  };
};

export const AnalyticsService = { forOperator, forAdmin };
