/**
 * Wraps an async Express handler so a rejected promise reaches the global
 * error handler. Express 5 forwards async rejections itself, but wrapping
 * keeps every controller identical and safe under Express 4 tooling too.
 */
import type { NextFunction, Request, RequestHandler, Response } from "express";

export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

export default asyncHandler;
