import type { Types } from "mongoose";

import type { AuthContext } from "../../middlewares/auth.js";
import { Appointment } from "../appointment/appointment.model.js";
import { OperatorService } from "../operator/operator.service.js";
import { Operator } from "../operator/operator.model.js";
import { Payment } from "../payment/payment.model.js";
import { Review } from "../review/review.model.js";
import { User } from "../user/user.model.js";
import { VerificationRequest } from "../verification/verification.model.js";
import type {
  AdminAnalytics,
  AdminMonthlyPoint,
  AdminRecentActivity,
  MonthlyRevenue,
  OperatorAnalytics,
} from "./analytics.interface.js";
import type { AnalyticsQueryInput } from "./analytics.schema.js";

/**
 * Business rule: revenue is only recognised from verified successful payments
 * (`Payment.status === "Paid"`). Appointment counts and review ratings come
 * from their own collections.
 */

const forOperator = async (actor: AuthContext, query: AnalyticsQueryInput): Promise<OperatorAnalytics> => {
  const operator = await OperatorService.requireForUser(actor.userId);
  const now = new Date();
  const dateRange: Record<string, Date> = {};
  if (query.from) dateRange.$gte = query.from;
  if (query.to) dateRange.$lte = query.to;

  const match: Record<string, unknown> = { operator: operator._id };
  if (Object.keys(dateRange).length) match.date = dateRange;

  // Challenge 1 — visible $match / $group / $project pipeline scoped to the
  // authenticated operator.
  const appointmentMonthly = await Appointment.aggregate<{
    month: string;
    appointmentCount: number;
    completedCount: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m", date: "$date" } },
        appointmentCount: { $sum: 1 },
        completedCount: {
          $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
        },
      },
    },
    {
      $project: {
        _id: 0,
        month: "$_id",
        appointmentCount: 1,
        completedCount: 1,
      },
    },
    { $sort: { month: 1 } },
  ]);

  // Verified revenue: payment must be Paid and belong to this operator's
  // appointment. Never sum consultation fees of unpaid bookings.
  const paymentMatch: Record<string, unknown> = {
    status: "Paid",
    "appointment.operator": operator._id,
  };
  if (Object.keys(dateRange).length) paymentMatch["appointment.date"] = dateRange;

  const revenueMonthly = await Payment.aggregate<{
    month: string;
    totalRevenue: number;
  }>([
    { $match: { status: "Paid" } },
    {
      $lookup: {
        from: "appointments",
        localField: "appointment",
        foreignField: "_id",
        as: "appointment",
      },
    },
    { $unwind: "$appointment" },
    { $match: paymentMatch },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m", date: "$appointment.date" } },
        totalRevenue: { $sum: "$amount" },
      },
    },
    { $project: { _id: 0, month: "$_id", totalRevenue: 1 } },
    { $sort: { month: 1 } },
  ]);

  const monthlyMap = new Map<string, MonthlyRevenue>();
  for (const entry of appointmentMonthly) {
    monthlyMap.set(entry.month, {
      month: entry.month,
      totalRevenue: 0,
      appointmentCount: entry.appointmentCount,
      completedCount: entry.completedCount,
    });
  }
  for (const entry of revenueMonthly) {
    const existing = monthlyMap.get(entry.month);
    if (existing) existing.totalRevenue = entry.totalRevenue;
    else {
      monthlyMap.set(entry.month, {
        month: entry.month,
        totalRevenue: entry.totalRevenue,
        appointmentCount: 0,
        completedCount: 0,
      });
    }
  }
  const monthly = [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month));

  const totalsPipeline = await Appointment.aggregate<{
    totalAppointments: number;
    completedAppointments: number;
    upcomingAppointments: number;
    cancelledAppointments: number;
    averageFee: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: null,
        totalAppointments: { $sum: 1 },
        completedAppointments: {
          $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
        },
        upcomingAppointments: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ["$status", ["Pending", "Confirmed", "InProgress"]] },
                  { $gte: ["$date", now] },
                ],
              },
              1,
              0,
            ],
          },
        },
        cancelledAppointments: {
          $sum: { $cond: [{ $eq: ["$status", "Cancelled"] }, 1, 0] },
        },
        averageFee: { $avg: "$consultationFee" },
      },
    },
    {
      $project: {
        _id: 0,
        totalAppointments: 1,
        completedAppointments: 1,
        upcomingAppointments: 1,
        cancelledAppointments: 1,
        averageFee: 1,
      },
    },
  ]);

  const statusBreakdown = await Appointment.aggregate<{ status: string; count: number }>([
    { $match: match },
    { $group: { _id: "$status", count: { $sum: 1 } } },
    { $project: { _id: 0, status: "$_id", count: 1 } },
    { $sort: { count: -1 } },
  ]);

  const rating = await Review.aggregate<{ averageRating: number; reviewCount: number }>([
    { $match: { operator: operator._id as Types.ObjectId } },
    { $group: { _id: null, averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } },
    { $project: { _id: 0, averageRating: 1, reviewCount: 1 } },
  ]);

  const totalRevenue = revenueMonthly.reduce((sum, entry) => sum + entry.totalRevenue, 0);
  const totals = totalsPipeline[0];

  return {
    monthly,
    totals: {
      totalRevenue,
      totalAppointments: totals?.totalAppointments ?? 0,
      completedAppointments: totals?.completedAppointments ?? 0,
      upcomingAppointments: totals?.upcomingAppointments ?? 0,
      cancelledAppointments: totals?.cancelledAppointments ?? 0,
      averageFee: totals?.averageFee ?? 0,
    },
    rating: rating[0] ?? { averageRating: 0, reviewCount: 0 },
    statusBreakdown,
  };
};

const forAdmin = async (): Promise<AdminAnalytics> => {
  const roleCounts = await User.aggregate<{ role: string; count: number }>([
    { $group: { _id: "$role", count: { $sum: 1 } } },
    { $project: { _id: 0, role: "$_id", count: 1 } },
  ]);
  const countByRole = (role: string) => roleCounts.find((entry) => entry.role === role)?.count ?? 0;
  const totalUsers = roleCounts.reduce((sum, entry) => sum + entry.count, 0);

  const [operatorStats] = await Operator.aggregate<{
    totalDoctors: number;
    totalClinics: number;
    pendingVerifications: number;
    verifiedOperators: number;
    suspendedOperators: number;
  }>([
    {
      $group: {
        _id: null,
        totalDoctors: {
          $sum: { $cond: [{ $eq: ["$operatorType", "Doctor"] }, 1, 0] },
        },
        totalClinics: {
          $sum: { $cond: [{ $eq: ["$operatorType", "Clinic"] }, 1, 0] },
        },
        pendingVerifications: {
          $sum: { $cond: [{ $eq: ["$verificationStatus", "Pending"] }, 1, 0] },
        },
        verifiedOperators: {
          $sum: { $cond: [{ $eq: ["$isVerified", true] }, 1, 0] },
        },
        suspendedOperators: {
          $sum: { $cond: [{ $eq: ["$isActive", false] }, 1, 0] },
        },
      },
    },
    {
      $project: {
        _id: 0,
        totalDoctors: 1,
        totalClinics: 1,
        pendingVerifications: 1,
        verifiedOperators: 1,
        suspendedOperators: 1,
      },
    },
  ]);

  const [appointmentStats] = await Appointment.aggregate<{
    totalAppointments: number;
    activeAppointments: number;
    completedAppointments: number;
  }>([
    {
      $group: {
        _id: null,
        totalAppointments: { $sum: 1 },
        activeAppointments: {
          $sum: { $cond: [{ $in: ["$status", ["Confirmed", "InProgress"]] }, 1, 0] },
        },
        completedAppointments: {
          $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
        },
      },
    },
    { $project: { _id: 0, totalAppointments: 1, activeAppointments: 1, completedAppointments: 1 } },
  ]);

  const [paymentStats] = await Payment.aggregate<{ totalRevenue: number; paidTransactions: number }>([
    { $match: { status: "Paid" } },
    {
      $group: {
        _id: null,
        totalRevenue: { $sum: "$amount" },
        paidTransactions: { $sum: 1 },
      },
    },
    { $project: { _id: 0, totalRevenue: 1, paidTransactions: 1 } },
  ]);

  const revenueMonthly = await Payment.aggregate<{ month: string; totalRevenue: number }>([
    { $match: { status: "Paid" } },
    {
      $group: {
        _id: {
          $dateToString: { format: "%Y-%m", date: { $ifNull: ["$paidAt", "$createdAt"] } },
        },
        totalRevenue: { $sum: "$amount" },
      },
    },
    { $project: { _id: 0, month: "$_id", totalRevenue: 1 } },
    { $sort: { month: 1 } },
  ]);

  const appointmentMonthly = await Appointment.aggregate<{ month: string; appointmentCount: number }>([
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m", date: "$date" } },
        appointmentCount: { $sum: 1 },
      },
    },
    { $project: { _id: 0, month: "$_id", appointmentCount: 1 } },
    { $sort: { month: 1 } },
  ]);

  const monthlyMap = new Map<string, AdminMonthlyPoint>();
  for (const entry of revenueMonthly) {
    monthlyMap.set(entry.month, {
      month: entry.month,
      totalRevenue: entry.totalRevenue,
      appointmentCount: 0,
    });
  }
  for (const entry of appointmentMonthly) {
    const existing = monthlyMap.get(entry.month);
    if (existing) existing.appointmentCount = entry.appointmentCount;
    else {
      monthlyMap.set(entry.month, {
        month: entry.month,
        totalRevenue: 0,
        appointmentCount: entry.appointmentCount,
      });
    }
  }
  const monthlyRevenue = [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month));

  const topSpecialties = await Appointment.aggregate<{ department: string; count: number }>([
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
    {
      $group: {
        _id: { $ifNull: ["$operator.specialization", "$operator.operatorType"] },
        count: { $sum: "$count" },
      },
    },
    { $match: { _id: { $nin: [null, ""] } } },
    { $project: { _id: 0, department: "$_id", count: 1 } },
    { $sort: { count: -1 } },
    { $limit: 6 },
  ]);

  const [recentAppointments, recentPayments, recentVerifications] = await Promise.all([
    Appointment.find()
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .populate("patient", "name")
      .populate("operator", "name")
      .lean(),
    Payment.find({ status: "Paid" })
      .sort({ paidAt: -1, createdAt: -1 })
      .limit(5)
      .populate("patient", "name")
      .lean(),
    VerificationRequest.find()
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .populate("operator", "name")
      .lean(),
  ]);

  const activity: AdminRecentActivity[] = [
    ...recentAppointments.map((item) => {
      const patient = item.patient as unknown as { name?: string } | null;
      const doctor = item.operator as unknown as { name?: string } | null;
      return {
        id: `appointment-${String(item._id)}`,
        type: "appointment" as const,
        title: `Appointment ${item.status}`,
        description: `${patient?.name ?? "Patient"} with ${doctor?.name ?? "Operator"}`,
        status: item.status,
        timestamp: (item.createdAt ?? item.date).toISOString(),
      };
    }),
    ...recentPayments.map((item) => {
      const patient = item.patient as unknown as { name?: string } | null;
      return {
        id: `payment-${String(item._id)}`,
        type: "payment" as const,
        title: `Payment received ৳${item.amount}`,
        description: `${patient?.name ?? "Patient"} · ${item.transactionId}`,
        status: item.status,
        timestamp: (item.paidAt ?? item.createdAt ?? new Date()).toISOString(),
      };
    }),
    ...recentVerifications.map((item) => {
      const operator = item.operator as unknown as { name?: string } | null;
      return {
        id: `verification-${String(item._id)}`,
        type: "verification" as const,
        title: `Verification ${item.status.toLowerCase()}`,
        description: operator?.name ?? "Operator application",
        status: item.status,
        timestamp: (item.updatedAt ?? item.createdAt ?? new Date()).toISOString(),
      };
    }),
  ]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 8);

  return {
    totalUsers,
    totalPatients: countByRole("USER"),
    totalOperators: countByRole("OPERATOR"),
    totalDoctors: operatorStats?.totalDoctors ?? 0,
    totalClinics: operatorStats?.totalClinics ?? 0,
    totalAdmins: countByRole("ADMIN"),
    totalAppointments: appointmentStats?.totalAppointments ?? 0,
    activeAppointments: appointmentStats?.activeAppointments ?? 0,
    completedAppointments: appointmentStats?.completedAppointments ?? 0,
    totalRevenue: paymentStats?.totalRevenue ?? 0,
    paidTransactions: paymentStats?.paidTransactions ?? 0,
    pendingVerifications: operatorStats?.pendingVerifications ?? 0,
    verifiedOperators: operatorStats?.verifiedOperators ?? 0,
    suspendedOperators: operatorStats?.suspendedOperators ?? 0,
    monthlyRevenue,
    topSpecialties,
    recentActivity: activity,
  };
};

export const AnalyticsService = { forOperator, forAdmin };
