/** Real, database-derived figures for the public homepage trust section. */
export interface PublicStatistics {
  /** Completed consultations across the platform. */
  consultations: number;
  /** Verified, active doctor profiles. */
  verifiedDoctors: number;
  /** Verified, active clinic profiles. */
  clinics: number;
  /** Active medical departments. */
  departments: number;
  /** Average review rating (0 when there are no reviews yet). */
  averageRating: number;
  /** Percentage of reviews rated 4 or 5 stars. */
  satisfactionRate: number;
  /** Total number of reviews counted. */
  reviewCount: number;
}
