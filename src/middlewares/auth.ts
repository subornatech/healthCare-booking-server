/**
 * Authentication middleware.
 *
 * Identity is derived exclusively from a verified JWT issued by the Better
 * Auth JWT plugin (which signs `sub` = user id and the `role` claim). The
 * database is then queried so a stale token cannot preserve a revoked role.
 *
 *   - no/invalid token             → 401
 *   - valid token, wrong role      → 403
 *   - OPERATOR routes resolve the operator document from `user._id`
 *
 * Client-supplied `userId` / `role` / `doctorId` never enter this flow.
 *
 * Test note: scripts/verify-modules.ts signs tokens with BETTER_AUTH_SECRET,
 * exactly as the Better Auth JWT plugin does, to exercise the HTTP boundary.
 */
import { verify, type JwtPayload } from "jsonwebtoken";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Document, Types } from "mongoose";

import env from "../config/env";
import { AppError } from "../errors/app-error";
import { Operator } from "../modules/operator/operator.model";
import { User } from "../modules/user/user.model";
import type { Role } from "../modules/user/user.interface";

export type AuthContext = {
  /** The authenticated user's ObjectId. */
  userId: Types.ObjectId;
  role: Role;
  email: string;
  /** Set only when the user owns an Operator document. */
  operatorId?: Types.ObjectId;
  user: Document;
};

function extractToken(req: Request): string | undefined {
  const header = req.header("authorization");
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();
  return undefined;
}

export const requireAuth: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const token = extractToken(req);
    if (!token) throw AppError.unauthorized("A valid access token is required.");
    if (!env.BETTER_AUTH_SECRET) {
      throw new AppError(503, "AUTH_NOT_CONFIGURED", "Authentication is not configured on this server.");
    }

    let claims: JwtPayload;
    try {
      // Better Auth's JWT plugin signs with the same secret, HS256 by default.
      const verified = verify(token, env.BETTER_AUTH_SECRET, { algorithms: ["HS256"] });
      claims = typeof verified === "string" ? {} : verified;
    } catch {
      throw AppError.unauthorized("Your session is invalid or has expired.");
    }

    const rawId = claims.sub ?? claims.userId;
    if (typeof rawId !== "string") throw AppError.unauthorized("Your session is missing an identity.");

    // Roles come from the database, never from a stale/untrusted token claim.
    const user = await User.findById(rawId).lean();
    if (!user) throw AppError.unauthorized("This account no longer exists.");

    const role: Role = (["USER", "OPERATOR", "ADMIN"] as const).includes(user.role as Role)
      ? (user.role as Role)
      : "USER";

    const context: AuthContext = {
      userId: user._id,
      role,
      email: user.email,
      user: user as unknown as Document,
    };

    if (role === "OPERATOR") {
      const operator = await Operator.findOne({ userId: user._id }).select("_id").lean();
      if (operator) context.operatorId = operator._id as Types.ObjectId;
    }

    req.auth = context;
    next();
  } catch (error) {
    next(error);
  }
};

/** Rejects an authenticated user whose current role is not in `roles`. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      next(AppError.unauthorized());
      return;
    }
    if (!roles.includes(req.auth.role)) {
      next(AppError.forbidden("Your role cannot perform this action."));
      return;
    }
    next();
  };
}

/** Narrow helper used by services that must fail when no operator profile exists. */
export function operatorIdOf(req: Request): Types.ObjectId {
  if (!req.auth?.operatorId) {
    throw AppError.forbidden("An operator profile is required for this action.");
  }
  return req.auth.operatorId;
}

/** Narrow helper for the authenticated user id. */
export function userIdOf(req: Request): Types.ObjectId {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth.userId;
}
