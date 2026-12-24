/**
 * Global error handler — the only place an error becomes an HTTP response.
 *
 * Registered last in `app.ts` with four parameters, which is how Express
 * recognises an error middleware. It normalises every failure into the
 * frontend's envelope:
 *
 *   { success:false, error:{ code, message, details?, requestId? } }
 *
 * Rules:
 *  - `AppError` wins: its status/code/details are used verbatim.
 *  - Framework errors (Zod, Mongoose, JSON body parse) are translated.
 *  - Anything else becomes a generic 500 — stacks and driver messages are
 *    logged, never sent to the client (and never sent at all in production).
 */

import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError, type ErrorDetail } from "../errors/app-error.js";
import { getRequestId } from "./request-id.js";
import { logger } from "../shared/logger.js";
import { sendError } from "../shared/api-response.js";

const log = logger.child("http");

type Normalised = {
  status: number;
  code: string;
  message: string;
  details?: ErrorDetail[];
  /** `false` means the real message must not leave the server. */
  expose: boolean;
  cause?: unknown;
};

function normalise(err: unknown): Normalised {
  if (err instanceof AppError) {
    return {
      status: err.status,
      code: err.code,
      message: err.message,
      details: err.details,
      expose: err.expose,
      cause: err.cause,
    };
  }

  // A schema thrown directly rather than through the `validate` middleware.
  if (err instanceof ZodError) {
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Some of the submitted values are invalid.",
      details: err.issues.map((issue) => ({
        path: issue.path.length > 0 ? issue.path.join(".") : undefined,
        message: issue.message,
      })),
      expose: true,
    };
  }

  const candidate = err as
    | { name?: string; code?: number | string; message?: string; errors?: Record<string, { message: string }> }
    | undefined;

  // Malformed JSON body (express.json parse failure).
  if (candidate?.name === "SyntaxError" && "body" in (err as object)) {
    return {
      status: 400,
      code: "MALFORMED_JSON",
      message: "The request body is not valid JSON.",
      expose: true,
      cause: err,
    };
  }

  // Mongoose schema validation — surface each field's message.
  if (candidate?.name === "ValidationError" && candidate.errors) {
    const details: ErrorDetail[] = Object.entries(candidate.errors).map(([path, value]) => ({
      path,
      message: value?.message ?? "Invalid value.",
    }));
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Some of the submitted values are invalid.",
      details,
      expose: true,
      cause: err,
    };
  }

  // Mongoose cast failure (bad ObjectId, wrong type).
  if (candidate?.name === "CastError") {
    return {
      status: 400,
      code: "INVALID_REFERENCE",
      message: "A referenced identifier is not valid.",
      expose: true,
      cause: err,
    };
  }

  // MongoDB duplicate key → the unique indexes in database-design.md.
  if (candidate?.code === 11000) {
    return {
      status: 409,
      code: "DUPLICATE_RECORD",
      message: "A record with those details already exists.",
      expose: true,
      cause: err,
    };
  }

  return {
    status: 500,
    code: "INTERNAL_ERROR",
    message: "Something went wrong on our end.",
    expose: false,
    cause: err,
  };
}

export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // Headers already sent — hand off to Express's default handler.
  if (res.headersSent) {
    next(err);
    return;
  }

  const { status, code, message, details, expose, cause } = normalise(err);
  const requestId = getRequestId(res);

  const context: Record<string, unknown> = {
    requestId,
    status,
    code,
    method: req.method,
    path: req.originalUrl,
  };

  if (status >= 500) {
    // Full detail stays on the server.
    log.error(expose ? message : "Unhandled request failure", {
      ...context,
      error: cause instanceof Error ? cause.message : String(cause),
      stack: cause instanceof Error ? cause.stack : undefined,
    });
  } else {
    log.warn(message, context);
  }

  sendError(res, {
    status,
    code,
    message: expose ? message : "Something went wrong on our end.",
    details: expose ? details : undefined,
    requestId,
  });
}

export default globalErrorHandler;
