/** Analytics has no collection of its own — it reads Appointment/Review/etc. */

export type MonthlyRevenue = {
  month: string;
  totalRevenue: number;
  appointmentCount: number;
};

export type OperatorAnalytics = {
  monthly: MonthlyRevenue[];
  totals: { totalRevenue: number; totalAppointments: number; averageFee: number };
  rating: { averageRating: number; reviewCount: number };
};

export type AdminAnalytics = {
  totalUsers: number;
  totalAppointments: number;
  activeAppointments: number;
  totalRevenue: number;
  topSpecialties: Array<{ department: string; count: number }>;
};
