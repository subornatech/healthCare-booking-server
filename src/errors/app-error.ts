/**
 * Typed application error.
 *
 * Every failure the API returns should be an `AppError` (or be translated into
 * one by `globalErrorHandler`). It carries the three things the frontend's
 * `ApiError` model reads: HTTP status, a stable machine-readable `code`, and
 * optional per-field `details`.
 *
 *   throw AppError.conflict("SLOT_CONFLICT", "That slot is already booked.");
 *
 * → { success:false, error:{ code:"SLOT_CONFLICT", message:"…" } }  with 409
 */

export type ErrorDetail = {
  path?: string;
  message: string;
};

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ErrorDetail[];
  /** `false` marks errors whose message must never reach the client. */
  readonly expose: boolean;

  constructor(
    status: number,
    code: string,
    message: string,
    options: { details?: ErrorDetail[]; expose?: boolean; cause?: unknown } = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.expose = options.expose ?? status < 500;
    Error.captureStackTrace?.(this, AppError);
  }

  static badRequest(code: string, message: string, details?: ErrorDetail[]) {
    return new AppError(400, code, message, { details });
  }

  static unauthorized(message = "You need to sign in to continue.", code = "UNAUTHORIZED") {
    return new AppError(401, code, message);
  }

  static forbidden(message = "You do not have permission to do that.", code = "FORBIDDEN") {
    return new AppError(403, code, message);
  }

  static notFound(message = "The requested resource was not found.", code = "NOT_FOUND") {
    return new AppError(404, code, message);
  }

  static conflict(code: string, message: string, details?: ErrorDetail[]) {
    return new AppError(409, code, message, { details });
  }

  static unprocessable(code: string, message: string, details?: ErrorDetail[]) {
    return new AppError(422, code, message, { details });
  }

  static tooManyRequests(message = "Too many requests. Please try again shortly.") {
    return new AppError(429, "RATE_LIMITED", message);
  }

  static serviceUnavailable(code: string, message: string, options: { expose?: boolean } = {}) {
    return new AppError(503, code, message, options);
  }

  static internal(message = "Something went wrong on our end.", cause?: unknown) {
    return new AppError(500, "INTERNAL_ERROR", message, { expose: false, cause });
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
