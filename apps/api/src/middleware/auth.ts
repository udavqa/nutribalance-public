import type { Request, RequestHandler } from "express";
import type { Deps } from "../deps.ts";
import { forbidden, unauthorized } from "../lib/http.ts";
import { verifyAccessToken, type AuthUser } from "../services/auth.service.ts";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function requireAuth(deps: Deps): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw unauthorized();
    req.user = await verifyAccessToken(deps, header.slice(7));
    next();
  };
}

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== "admin") throw forbidden("Раздел доступен только администратору");
  next();
};

/** Текущий пользователь (после requireAuth). */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
