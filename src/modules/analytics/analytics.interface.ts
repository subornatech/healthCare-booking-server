/** Analytics has no collection of its own — it reads Appointment/Payment/Review/etc. */

export type MonthlyRevenue = {
  month: string;
  /** Verified revenue and appointment volume share the same month key. */
  totalRevenue: number;
  appointmentCount: number;
  completedCount: number;
};

export type OperatorAnalytics = {
  monthly: MonthlyRevenue[];
  totals: {
    /** Verified successful payments only. */
    totalRevenue: number;
    totalAppointments: number;
    completedAppointments: number;
    upcomingAppointments: number;
    cancelledAppointments: number;
    averageFee: number;
  };
  rating: { averageRating: number; reviewCount: number };
  statusBreakdown: Array<{ status: string; count: number }>;
};

export type AdminMonthlyPoint = {
  month: string;
  totalRevenue: number;
  appointmentCount: number;
};

export type AdminRecentActivity = {
  id: string;
  type: "appointment" | "payment" | "verification";
  title: string;
  description: string;
  status: string;
  timestamp: string;
};

export type AdminAnalytics = {
  totalUsers: number;
  totalPatients: number;
  totalOperators: number;
  totalDoctors: number;
  totalClinics: number;
  totalAdmins: number;
  totalAppointments: number;
  activeAppointments: number;
  completedAppointments: number;
  /** Verified successful payments only. */
  totalRevenue: number;
  paidTransactions: number;
  pendingVerifications: number;
  verifiedOperators: number;
  suspendedOperators: number;
  monthlyRevenue: AdminMonthlyPoint[];
  topSpecialties: Array<{ department: string; count: number }>;
  recentActivity: AdminRecentActivity[];
};
