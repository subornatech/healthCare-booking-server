/**
 * Attaches a request id to every response.
 *
 * The id is echoed in the `x-request-id` response header and embedded in error
 * payloads, so a user-reported failure can be matched to a line in the logs
 * without asking them for a stack trace.
 *
 * A caller-supplied id is honoured only when it looks safe, otherwise a fresh
 * UUID is generated (never trust an arbitrary header value verbatim).
 */

import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export const REQUEST_ID_HEADER = "x-request-id";

const SAFE_ID = /^[A-Za-z0-9._-]{1,64}$/;

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const id = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();

  res.locals.requestId = id;
  res.setHeader(REQUEST_ID_HEADER, id);
  next();
}

/** Read the id assigned by `requestId`. Safe to call from the error handler. */
export function getRequestId(res: Response): string | undefined {
  const value = res.locals?.requestId;
  return typeof value === "string" ? value : undefined;
}
