import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

/**
 * Environment configuration — validated once at boot.
 *
 * Why validation matters here: the previous version cast `process.env` values
 * with `as string`, so a missing or whitespace-padded value surfaced much
 * later as a confusing runtime failure. Now the process exits immediately with
 * a readable list of problems.
 *
 * All values are trimmed first, which quietly fixes the leading space that
 * currently sits in `DATABASE_URL` and the trailing space in `NODE_ENV`
 * without editing the developer's `.env`.
 *
 * Everything downstream imports `env` from this module — no other file reads
 * `process.env` directly.
 */

function readTrimmedEnv(): Record<string, string | undefined> {
  const source: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(process.env)) {
    source[key] = typeof value === "string" ? value.trim() : value;
  }
  return source;
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_NAME: z.string().min(1).default("healthCare-booking"),

  /** Comma-separated browser origins allowed by CORS. */
  CLIENT_URL: z.string().min(1).default("http://localhost:3000"),
  /** Optional alias for CLIENT_URL used by payment redirect configuration. */
  FRONTEND_URL: z.string().min(1).optional(),

  /** Publicly reachable backend origin, used to build SSLCommerz callbacks. */
  PUBLIC_API_URL: z.string().min(1).default("http://localhost:8080"),
  /** Optional alias for PUBLIC_API_URL used by SSLCommerz callback URLs. */
  BACKEND_URL: z.string().min(1).optional(),

  /** Requests per IP per 15-minute window. */
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
  LOG_LEVEL: z.string().min(1).optional(),

  // ── Phase 1: auth ────────────────────────────────────────────────
  // Optional so the API still boots before Better Auth is mounted.
  BETTER_AUTH_SECRET: z.string().min(1).optional(),
  BETTER_AUTH_URL: z.string().min(1).optional(),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),

  // ── Phase 4: SSLCommerz Sandbox ──────────────────────────────────
  SSLCOMMERZ_STORE_ID: z.string().min(1).optional(),
  SSLCOMMERZ_STORE_PASSWORD: z.string().min(1).optional(),
  SSLCOMMERZ_IS_LIVE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SSLCOMMERZ_IS_SANDBOX: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  SSLCOMMERZ_BASE_URL: z.string().min(1).optional(),
  SSLCOMMERZ_SUCCESS_URL: z.string().min(1).optional(),
  SSLCOMMERZ_FAIL_URL: z.string().min(1).optional(),
  SSLCOMMERZ_CANCEL_URL: z.string().min(1).optional(),
  SSLCOMMERZ_IPN_URL: z.string().min(1).optional(),

  // ── Phase 7: Gemini ──────────────────────────────────────────────
  GEMINI_API_KEY: z.string().min(1).optional(),

  // ── Controlled admin provisioning (server-side only) ───────────
  ADMIN_EMAIL: z.string().min(1).optional(),
  ADMIN_PASSWORD: z.string().min(1).optional(),

  // ── Integrations ─────────────────────────────────────────────────
  IMGBB_API_KEY: z.string().min(1).optional(),
});

const parsed = envSchema.safeParse(readTrimmedEnv());

if (!parsed.success) {
  console.error("\n✖ Invalid environment configuration:\n");
  for (const issue of parsed.error.issues) {
    console.error(`   • ${issue.path.join(".") || "(root)"} — ${issue.message}`);
  }
  console.error("\n   Copy api/.env.example to api/.env and fill in the required values.\n");
  process.exit(1);
}

export const env = Object.freeze(parsed.data);

/** Browser origins allowed by CORS, already split and de-blanked. */
export const allowedOrigins: readonly string[] = Object.freeze(
  [env.FRONTEND_URL, ...env.CLIENT_URL.split(",")]
    .filter((origin): origin is string => Boolean(origin))
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean),
);

/** Resolved frontend base URL for redirects (prefers FRONTEND_URL, falls back to CLIENT_URL[0]). */
export const frontendUrl = (env.FRONTEND_URL ?? allowedOrigins[0] ?? "http://localhost:3000").replace(/\/$/, "");

/** Resolved backend base URL for gateway callbacks (prefers BACKEND_URL, falls back to PUBLIC_API_URL). */
export const backendUrl = (env.BACKEND_URL ?? env.PUBLIC_API_URL).replace(/\/$/, "");

export type Env = typeof env;

export default env;
