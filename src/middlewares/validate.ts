/**
 * Zod validation middleware.
 *
 *   router.post("/", validate(createOperatorSchema), controller.create);
 *   router.get("/", validate(searchQuerySchema, "query"), controller.list);
 *   router.post("/", validateRequest(PaymentValidation.initiatePayment), controller.initiate);
 *
 * On success the parsed (and coerced) value replaces the raw input, so
 * controllers only ever see data that already passed validation.
 * On failure it forwards a 400 `AppError` with per-field `details`, which
 * `globalErrorHandler` renders into the envelope the frontend expects.
 *
 * Express 5 gotcha: `req.query` is a prototype **getter** with no setter, so a
 * plain assignment throws in strict mode. It is shadowed with an own data
 * property instead.
 */

import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodError, ZodType } from "zod";
import { AppError, type ErrorDetail } from "../errors/app-error.js";

export type ValidationSource = "body" | "query" | "params";

export type RequestValidationParts = {
  body?: unknown;
  params?: unknown;
  query?: unknown;
};

function formatZodIssues(error: ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join(".") : undefined,
    message: issue.message,
  }));
}

function assignValidatedPart(req: Request, source: ValidationSource, value: unknown): void {
  if (source === "body") {
    req.body = value;
  } else {
    // Express 5 exposes `req.query` (and potentially other request properties) as
    // getter-only properties on the prototype. Shadow with an own data property
    // instead of attempting direct reassignment.
    Object.defineProperty(req, source, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
}

export function validate<T>(
  schema: ZodType<T>,
  source: ValidationSource = "body",
): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      next(
        AppError.badRequest(
          "VALIDATION_ERROR",
          "Some of the submitted values are invalid.",
          formatZodIssues(result.error),
        ),
      );
      return;
    }

    assignValidatedPart(req, source, result.data);
    next();
  };
}

/**
 * Validate `body`, `params`, and/or `query` together against a single Zod schema.
 */
export function validateRequest<T extends RequestValidationParts>(
  schema: ZodType<T>,
): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse({
      body: req.body,
      params: req.params,
      query: req.query,
    });

    if (!result.success) {
      next(
        AppError.badRequest(
          "VALIDATION_ERROR",
          "Some of the submitted values are invalid.",
          formatZodIssues(result.error),
        ),
      );
      return;
    }

    if ("body" in result.data && result.data.body !== undefined) {
      assignValidatedPart(req, "body", result.data.body);
    }
    if ("params" in result.data && result.data.params !== undefined) {
      assignValidatedPart(req, "params", result.data.params);
    }
    if ("query" in result.data && result.data.query !== undefined) {
      assignValidatedPart(req, "query", result.data.query);
    }

    next();
  };
}
