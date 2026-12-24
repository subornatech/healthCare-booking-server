/**
 * Zod validation middleware.
 *
 *   router.post("/", validate(createOperatorSchema), controller.create);
 *   router.get("/", validate(searchQuerySchema, "query"), controller.list);
 *
 * On success the parsed (and coerced) value replaces the raw input, so
 * controllers only ever see data that already passed validation.
 * On failure it throws a 400 `AppError` with per-field `details`, which
 * `globalErrorHandler` renders into the envelope the frontend expects.
 *
 * Express 5 gotcha: `req.query` is a prototype **getter** with no setter, so a
 * plain assignment throws in strict mode. It is shadowed with an own data
 * property instead.
 */

import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodType } from "zod";
import { AppError } from "../errors/app-error.js";

export type ValidationSource = "body" | "query" | "params";

export function validate<T>(
  schema: ZodType<T>,
  source: ValidationSource = "body",
): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.length > 0 ? issue.path.join(".") : undefined,
        message: issue.message,
      }));

      next(
        AppError.badRequest(
          "VALIDATION_ERROR",
          "Some of the submitted values are invalid.",
          details,
        ),
      );
      return;
    }

    if (source === "body") {
      req.body = result.data;
    } else if (source === "params") {
      Object.assign(req.params, result.data);
    } else {
      Object.defineProperty(req, "query", {
        value: result.data,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }

    next();
  };
}
