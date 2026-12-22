import type { RequestHandler } from "express";

/**
 * CORS для веб-версии приложения (мобильным клиентам не нужен). Авторизация — заголовком Bearer,
 * cookie не используются, поэтому разрешенные источники задаются списком CORS_ORIGINS или «*».
 */
export function cors(allowed: string[]): RequestHandler {
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && (allowed.includes("*") || allowed.includes(origin))) {
      res.setHeader("Access-Control-Allow-Origin", allowed.includes("*") ? "*" : origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Max-Age", "600");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  };
}
