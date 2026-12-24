/**
 * Authentication middleware — Better Auth is the only authority.
 *
 * A request is accepted only after a JWT has been cryptographically verified
 * by Better Auth's JWT plugin (JWKS signature + expiry + issuer + audience).
 * The JWT is obtained either from the `Authorization` header or, for the
 * browser's cookie session, minted server-side from that session via
 * `auth.api.getToken`. Roles and user ids are then re-read from MongoDB —
 * a token claim is never used as an authorization decision on its own.
 */
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Document, Types } from "mongoose";

import { asHeaders, auth } from "../config/auth.js";
import { AppError } from "../errors/app-error.js";
import { Operator } from "../modules/operator/operator.model.js";
import { User } from "../modules/user/user.model.js";
import type { Role } from "../modules/user/user.interface.js";

export type AuthContext = {
  userId: Types.ObjectId;
  role: Role;
  email: string;
  operatorId?: Types.ObjectId;
  user: Document;
  /** Verified JWT subject — recorded for audit/debugging only. */
  tokenSubject: string;
};

type Claims = { sub: string; role?: string };

function bearerToken(req: Request): string | undefined {
  const header = req.header("authorization");
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();
  return undefined;
}

async function verifyJwt(token: string): Promise<Claims> {
  const result = await auth.api.verifyJWT({ body: { token } });
  const payload = result?.payload;
  if (!payload?.sub) throw AppError.unauthorized("Your session is invalid or has expired.");

  return {
    sub: payload.sub,
    role: typeof payload.role === "string" ? payload.role : undefined,
  };
}

/** Exchange a valid database session cookie for a signed JWT, server-side. */
async function claimsFromSession(req: Request): Promise<Claims> {
  if (!req.headers.cookie) throw AppError.unauthorized("A valid access token is required.");
  try {
    const { token } = await auth.api.getToken({ headers: asHeaders(req.headers) });
    return await verifyJwt(token);
  } catch {
    throw AppError.unauthorized("Your session is invalid or has expired.");
  }
}

export const requireAuth: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const token = bearerToken(req);
    const claims = token ? await verifyJwt(token) : await claimsFromSession(req);

    // Identity and role come from the database, never from a client payload
    // or an unverified/stale token claim.
    const user = await User.findById(claims.sub).lean();
    if (!user) throw AppError.unauthorized("This account no longer exists.");

    const role: Role = (["USER", "OPERATOR", "ADMIN"] as const).includes(user.role as Role)
      ? (user.role as Role)
      : "USER";

    const context: AuthContext = {
      userId: user._id,
      role,
      email: user.email,
      user: user as unknown as Document,
      tokenSubject: claims.sub,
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

export function operatorIdOf(req: Request): Types.ObjectId {
  if (!req.auth?.operatorId) {
    throw AppError.forbidden("An operator profile is required for this action.");
  }
  return req.auth.operatorId;
}

export function userIdOf(req: Request): Types.ObjectId {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth.userId;
}
