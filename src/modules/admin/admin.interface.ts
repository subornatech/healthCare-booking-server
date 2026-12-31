import type { Types } from "mongoose";

export type AuditAction =
  | "VERIFICATION_APPROVED"
  | "VERIFICATION_REJECTED"
  | "VERIFICATION_RESET"
  | "OPERATOR_SUSPENDED"
  | "OPERATOR_REACTIVATED"
  | "OPERATOR_CREATED"
  | "OPERATOR_UPDATED"
  | "OPERATOR_DELETED"
  | "USER_ROLE_CHANGED"
  | "REVIEW_MODERATED"
  | "REVIEW_DELETED";

export type AuditTargetType = "OPERATOR" | "USER" | "REVIEW";

export interface IAuditLog {
  /** Admin who performed the action — always injected from the session. */
  actor: Types.ObjectId;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: Types.ObjectId;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}
