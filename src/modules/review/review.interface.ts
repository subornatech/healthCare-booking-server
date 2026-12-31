import type { Types } from "mongoose";

export const REVIEW_STATUSES = ["visible", "hidden", "reported"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface IReviewCategories {
  communication?: number;
  professionalism?: number;
  waitingTime?: number;
  consultationExperience?: number;
}

export interface IReview {
  appointment: Types.ObjectId;
  patient: Types.ObjectId;
  operator: Types.ObjectId;
  rating: number;
  title?: string;
  comment: string;
  categories?: IReviewCategories;
  status: ReviewStatus;
  reportReason?: string;
  reportedBy?: Types.ObjectId;
  reportedAt?: Date;
  moderatedBy?: Types.ObjectId;
  moderatedAt?: Date;
  moderationNote?: string;
  createdAt?: Date;
  updatedAt?: Date;
}
