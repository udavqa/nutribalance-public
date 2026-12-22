import type { ErrorRequestHandler, RequestHandler } from "express";
import type { z } from "zod";

/** Ошибка с HTTP-статусом и кодом для клиента. Ответ: { error: { code, message, details? } }. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new HttpError(400, "validation_error", message, details);
export const unauthorized = (message = "Требуется авторизация") => new HttpError(401, "unauthorized", message);
export const forbidden = (message = "Недостаточно прав") => new HttpError(403, "forbidden", message);
export const notFound = (message = "Не найдено", code = "not_found", details?: unknown) =>
  new HttpError(404, code, message, details);
export const conflict = (message: string, code = "conflict") => new HttpError(409, code, message);
export const unprocessable = (message: string, code: string, details?: unknown) =>
  new HttpError(422, code, message, details);

/** Проверка тела/параметров запроса схемой zod; ошибки — по полям. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    fields[key] ??= issue.message;
  }
  throw badRequest(Object.values(fields)[0] ?? "Некорректные данные", { fields });
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(notFound("Метод не найден"));

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err?.type === "entity.parse.failed") {
    res.status(400).json({ error: { code: "invalid_json", message: "Некорректный JSON" } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: "internal", message: "Внутренняя ошибка сервера" } });
};
