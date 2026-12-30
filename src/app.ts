import express, { type Application, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";

import router from "./routes/index.js";
import { AdminRoutes } from "./modules/admin/admin.route.js";
import { AnalyticsRoutes } from "./modules/analytics/analytics.route.js";
import { AppointmentRoutes } from "./modules/appointment/appointment.route.js";
import { OperatorRoutes } from "./modules/operator/operator.route.js";
import { PaymentRoutes } from "./modules/payment/payment.route.js";
import { SlotRoutes } from "./modules/slot/slot.route.js";
import { authHandler } from "./config/auth.js";
import env, { allowedOrigins } from "./config/env.js";
import { requestId } from "./middlewares/request-id.js";
import { notFound } from "./middlewares/not-found.js";
import globalErrorHandler from "./middlewares/globalErrorHandler.js";
import { logger } from "./shared/logger.js";

const log = logger.child("app");

const app: Application = express();

/*
 * Render terminates TLS at its own proxy. Trust exactly one hop so `req.ip`
 * (used by the rate limiter) and secure cookie flags resolve correctly.
 * Without this express-rate-limit refuses to run correctly behind a proxy.
 */
app.set("trust proxy", 1);

// ── Security headers ─────────────────────────────────────────────────
app.use(helmet());

// ── Correlation id (before everything that might log) ────────────────
app.use(requestId);

// ── CORS ─────────────────────────────────────────────────────────────
// Explicit allow-list + credentials. A wildcard origin is incompatible with
// credentialed cookies, which Better Auth depends on.
app.use(
  cors({
    origin(origin, callback) {
      // No Origin header → server-to-server (SSLCommerz IPN, curl, health).
      if (!origin) {
        callback(null, true);
        return;
      }
      callback(null, allowedOrigins.includes(origin));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id"],
    maxAge: 600,
  }),
);

// ── Auth authority (before body parsing: Better Auth reads raw bodies) ─
app.use("/api/auth", authHandler);

// ── Body parsing ─────────────────────────────────────────────────────
// Profile image uploads arrive as base64 data URLs — allow a larger body for
// those routes only; every other endpoint keeps the strict 100kb limit.
app.use("/api/v1/uploads", express.json({ limit: "8mb" }));
app.use("/api/v1/users/me/avatar", express.json({ limit: "8mb" }));
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

// ── Rate limiting ────────────────────────────────────────────────────
// Global backstop; auth and AI routes get their own tighter limits in Phase 1.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  // Health checks must never be throttled or Render will restart the service.
  skip: (req) => req.path === "/api/health",
  message: {
    success: false,
    error: { code: "RATE_LIMITED", message: "Too many requests. Please try again shortly." },
  },
});
app.use(limiter);

// ── Routes ───────────────────────────────────────────────────────────
app.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "CareSync API is running",
  });
});

/*
 * Liveness/readiness probe for Render.
 * Returns 503 when MongoDB is unreachable so the platform reports a degraded
 * instance instead of serving traffic it cannot fulfil.
 */
app.get("/api/health", (_req: Request, res: Response) => {
  // Mongoose ReadyState: 0 disconnected · 1 connected · 2 connecting ·
  // 3 disconnecting · 99 uninitialized (typed as a union, hence a lookup table).
  const states: Record<number, string> = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
    99: "uninitialized",
  };
  const readyState: number = mongoose.connection.readyState;
  const database = states[readyState] ?? "unknown";
  const healthy = readyState === 1;

  res.status(healthy ? 200 : 503).json({
    success: healthy,
    data: {
      status: healthy ? "ok" : "degraded",
      database,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    },
  });
});

// Unversioned `/api/*` aliases reusing the existing module routers so both
// `/api/*` and `/api/v1/*` serve the exact same protected handlers.
app.use("/api/admin", AdminRoutes);
app.use("/api/analytics", AnalyticsRoutes);
app.use("/api/appointments", AppointmentRoutes);
app.use("/api/operators", OperatorRoutes);
app.use("/api/payments", PaymentRoutes);
app.use("/api/slots", SlotRoutes);
app.use("/api/v1", router);

// ── 404, then the error boundary (both must be last) ─────────────────
app.use(notFound);
app.use(globalErrorHandler);

log.info("Express application configured", {
  env: env.NODE_ENV,
  origins: allowedOrigins.length,
  rateLimit: env.RATE_LIMIT_MAX,
});

export default app;
