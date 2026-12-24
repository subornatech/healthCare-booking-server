/**
 * 404 handler for unmatched routes.
 *
 * Mounted after every router and before `globalErrorHandler`. Without it,
 * Express 5 answers unknown API paths with a plain-text/HTML body, which the
 * frontend cannot parse into an `ApiError`.
 */

import type { Request, Response } from "express";
import { sendError } from "../shared/api-response.js";

export function notFound(req: Request, res: Response): void {
  sendError(res, {
    status: 404,
    code: "ROUTE_NOT_FOUND",
    message: `Cannot ${req.method} ${req.originalUrl}`,
    requestId: res.locals?.requestId,
  });
}
