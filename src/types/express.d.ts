import type { AuthContext } from "../middlewares/auth.js";

declare global {
  namespace Express {
    interface Request {
      /** Populated by requireAuth — the only trusted source of identity. */
      auth?: AuthContext;
    }
  }
}

export {};
