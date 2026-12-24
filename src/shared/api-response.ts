/**
 * Response helpers — the single place the success envelope is produced.
 *
 * The shape is fixed by the frontend contract (`web/src/types/api.ts`):
 *
 *   success → { success: true, data, meta? }
 *   error   → { success: false, error: { code, message, details?, requestId? } }
 *
 * Never build a response body by hand in a controller; use these so the
 * frontend's `unwrapResponse()` can rely on the shape.
 */

import type { Response } from "express";
import type { ErrorDetail } from "../errors/app-error.js";

export type ApiMeta = {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  hasMore?: boolean;
};

export type SuccessEnvelope<T> = {
  success: true;
  data: T;
  message?: string;
  meta?: ApiMeta;
};

export type ErrorEnvelope = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
    requestId?: string;
  };
};

/** Send a success payload. `status` defaults to 200 (use 201 for creates). */
export function sendSuccess<T>(
  res: Response,
  data: T,
  options: { status?: number; message?: string; meta?: ApiMeta } = {},
): void {
  const body: SuccessEnvelope<T> = { success: true, data };
  if (options.message !== undefined) body.message = options.message;
  if (options.meta !== undefined) body.meta = options.meta;

  res.status(options.status ?? 200).json(body);
}

/** Send an error payload. Prefer throwing `AppError` and letting the handler call this. */
export function sendError(
  res: Response,
  options: {
    status: number;
    code: string;
    message: string;
    details?: ErrorDetail[];
    requestId?: string;
  },
): void {
  const body: ErrorEnvelope = {
    success: false,
    error: {
      code: options.code,
      message: options.message,
      ...(options.details ? { details: options.details } : {}),
      ...(options.requestId ? { requestId: options.requestId } : {}),
    },
  };
  res.status(options.status).json(body);
}
