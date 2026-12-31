/**
 * Better Auth configuration for CareSync.
 *
 * Uses MongoDB sessions plus the JWT plugin so Express middleware can verify
 * signed tokens against Better Auth's JWKS. No auth hooks are used for now.
 */
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import bcrypt from "bcryptjs";

import env, { allowedOrigins } from "./env.js";
import { closeDB, createTrackedMongoDb, mongoClient, mongoDb } from "./db.js";
import { PASSWORD_POLICY_MESSAGE, validatePasswordPolicy } from "../shared/password.js";
import { logger } from "../shared/logger.js";

const log = logger.child("auth");

const BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET;
if (!BETTER_AUTH_SECRET) {
  throw new Error("BETTER_AUTH_SECRET is required. Add it to api/.env");
}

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
  // Wrap the shared Db handle so Better Auth's fire-and-forget index builds
  // are tracked and awaited inside `closeDB()` before the pool closes.
  database: mongodbAdapter(createTrackedMongoDb(mongoDb), {
    client: mongoClient,
  }),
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
        input: false,
        returned: true,
      },
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh once per day
    cookieCache: { enabled: false },
  },

  plugins: [
    jwt({
      jwt: {
        expirationTime: "15m",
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

export const authHandler = toNodeHandler(auth);
export const asHeaders = fromNodeHeaders;

log.info("Better Auth configured", {
  emailPassword: true,
  googleOAuth: !!socialProviders.google,
  jwtPlugin: true,
  crossSiteCookies,
});

export async function closeAuthDatabase(): Promise<void> {
  await closeDB();
}
