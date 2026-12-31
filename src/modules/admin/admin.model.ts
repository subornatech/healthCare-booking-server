import mongoose, { Schema } from "mongoose";

import type { AuditAction, AuditTargetType, IAuditLog } from "./admin.interface.js";

const AUDIT_ACTIONS: AuditAction[] = [
  "VERIFICATION_APPROVED",
  "VERIFICATION_REJECTED",
  "VERIFICATION_RESET",
  "OPERATOR_SUSPENDED",
  "OPERATOR_REACTIVATED",
  "OPERATOR_CREATED",
  "OPERATOR_UPDATED",
  "OPERATOR_DELETED",
  "USER_ROLE_CHANGED",
  "REVIEW_MODERATED",
  "REVIEW_DELETED",
];

const auditLogSchema = new Schema<IAuditLog>(
  {
    actor: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    targetType: {
      type: String,
      enum: ["OPERATOR", "USER", "REVIEW"] satisfies AuditTargetType[],
      required: true,
    },
    targetId: { type: Schema.Types.ObjectId, required: true },
    summary: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actor: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });

export const AuditLog =
  mongoose.models.AuditLog || mongoose.model<IAuditLog>("AuditLog", auditLogSchema);
