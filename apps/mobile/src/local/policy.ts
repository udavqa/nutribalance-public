import { ApiError } from "@/api/errors";

/**
 * Что делать с запросом из очереди после ошибки: сеть, сбой сервера, истекшая сессия и лимит — повторить позже;
 * остальные 4xx сервер не примет и повторно — снять с очереди, чтобы не блокировать остальные изменения.
 */
export function outboxDecision(error: unknown): "retry" | "drop" {
  if (!(error instanceof ApiError)) return "retry";
  if (error.isNetwork || error.status >= 500 || error.status === 401 || error.status === 429) return "retry";
  return "drop";
}
