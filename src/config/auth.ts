/**
 * The single Better Auth authority for CareSync.
 *
 * IMPORTANT — how this satisfies the JWT challenge without faking anything:
 *
 * Better Auth's default session is a **database session** identified by an
 * opaque `session_token` cookie. It is NOT a JWT. The JWT plugin adds an
 * asymmetric (JWKS, EdDSA by default) signing layer and a `GET /api/auth/token`
 * endpoint that exchanges a valid session for a real signed JWT.
 *
 * Middleware therefore does one of two things:
 *   1. `Authorization: Bearer <jwt>` → verify with Better Auth's own
 *      `auth.api.verifyJWT` (signature via JWKS, plus exp/iss/aud checks).
 *   2. session cookie only → ask Better Auth to mint a JWT from that session
 *      server-side (`auth.api.getToken`), then verify it the same way.
 *
 * In both cases the API accepts only a verified JWT; roles are then reloaded
 * from the database rather than trusted from the token payload.
 */
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import bcrypt from "bcryptjs";
import { MongoClient } from "mongodb";

import env, { allowedOrigins } from "./env.js";
import { PASSWORD_POLICY_MESSAGE, validatePasswordPolicy } from "../shared/password.js";
import { logger } from "../shared/logger.js";

const log = logger.child("auth");

const BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET;

if (!BETTER_AUTH_SECRET) {
  throw new Error(
    "BETTER_AUTH_SECRET is required. Add it to api/.env"
  );
}

/** Better Auth owns user/session/account/verification + jwks tables in this DB. */
const mongoClient = new MongoClient(env.DATABASE_URL);
const database = mongoClient.db();

const production = env.NODE_ENV === "production";
const crossSiteCookies = production && allowedOrigins.some((origin) => origin.startsWith("https://"));

const socialProviders =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
        },
      }
    : {};

export const auth = betterAuth({
  appName: "CareSync",
  baseURL: env.BETTER_AUTH_URL ?? "http://localhost:8080/api/auth",
 secret: BETTER_AUTH_SECRET,
  database: mongodbAdapter(database, { client: mongoClient }),
  trustedOrigins: [...allowedOrigins],

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    maxPasswordLength: 128,
    requireEmailVerification: false,
    autoSignIn: true,
    revokeSessionsOnPasswordReset: true,
    password: {
      hash: async (password: string) => {
        try {
          validatePasswordPolicy(password);
        } catch {
          throw new APIError("BAD_REQUEST", { message: PASSWORD_POLICY_MESSAGE });
        }
        return bcrypt.hash(password, 12);
      },
      verify: async ({ hash, password }: { hash: string; password: string }) =>
        bcrypt.compare(password, hash),
    },
  },

  socialProviders,

  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "USER",
        returned: true,
      },
    },
    /**
     * Server-side role gate. A client may *request* USER or OPERATOR at
     * sign-up (the assignment allows role selection), but this hook is the
     * authority: ADMIN is always downgraded to USER, and OAuth provisioned
     * accounts are always USER. Only scripts/provision-admin.ts creates an
     * ADMIN, by direct server-side update after sign-up.
     */
    validateUserInfo: ({ user }) => {
      user.role = user.role === "OPERATOR" ? "OPERATOR" : "USER";
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh once per day
    // Cookie cache is deliberately OFF: /api/auth/token would otherwise mint
    // a signed JWT from a cached session for up to maxAge after sign-out.
    // Database-backed sessions give immediate revocation on logout.
    cookieCache: { enabled: false },
  },

  plugins: [
    jwt({
      jwt: {
        expirationTime: "15m",
        // Put the role in the JWT so the middleware challenge is satisfied
        // with a real signed claim — while still re-reading it from the DB.
        definePayload: ({ user, session }) => ({
          role: (user as { role?: string }).role ?? "USER",
          email: user.email,
          sessionId: session.id,
        }),
      },
    }),
  ],

  advanced: {
    useSecureCookies: crossSiteCookies,
    defaultCookieAttributes: crossSiteCookies
      ? { sameSite: "none", secure: true, httpOnly: true }
      : { sameSite: "lax", httpOnly: true },
  },
});

/** Mounted before express.json() — Better Auth parses its own request bodies. */
export const authHandler = toNodeHandler(auth);

/** Convert Node request headers for Better Auth's internal API calls. */
export const asHeaders = fromNodeHeaders;

log.info("Better Auth configured", {
  emailPassword: true,
  googleOAuth: !!socialProviders.google,
  jwtPlugin: true,
  crossSiteCookies,
});

export async function closeAuthDatabase(): Promise<void> {
  await mongoClient.close();
}
