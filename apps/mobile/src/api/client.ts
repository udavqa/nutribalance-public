// HTTP-клиент: токены, обновление access-токена по refresh-токену, единый формат ошибок.
import { secureStorage } from "@/lib/secure";
import { API_URL } from "@/lib/config";
import { ApiError, type ApiErrorBody } from "./errors";

export { ApiError };

const REFRESH_KEY = "nb.refreshToken";

let accessToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;
let onSessionExpired: () => void = () => {};

export function setSessionExpiredHandler(handler: () => void) {
  onSessionExpired = handler;
}

export async function saveSession(tokens: { accessToken: string; refreshToken: string }) {
  accessToken = tokens.accessToken;
  await secureStorage.set(REFRESH_KEY, tokens.refreshToken);
}

export async function clearSession() {
  accessToken = null;
  await secureStorage.remove(REFRESH_KEY);
}

export async function storedRefreshToken(): Promise<string | null> {
  return secureStorage.get(REFRESH_KEY);
}

export async function hasStoredSession(): Promise<boolean> {
  return Boolean(await storedRefreshToken());
}

/** Обмен refresh-токена на новую пару; параллельные запросы ждут одно обновление. */
export function refreshSession(): Promise<boolean> {
  refreshPromise ??= (async () => {
    const refreshToken = await secureStorage.get(REFRESH_KEY);
    if (!refreshToken) return false;
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (res.status === 401) {
        await clearSession();
        onSessionExpired();
        return false;
      }
      if (!res.ok) return false;
      await saveSession(await res.json());
      return true;
    } catch {
      // Нет сети — сессию сохраняем, работаем офлайн
      return false;
    }
  })().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
  timeoutMs?: number;
}

export async function apiRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, timeoutMs = 15000 } = opts;

  const send = async () => {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    return fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  };

  let res: Response;
  try {
    if (auth && !accessToken) await refreshSession();
    res = await send();
    if (auth && res.status === 401 && (await refreshSession())) res = await send();
  } catch {
    throw new ApiError(0, "network", "Нет соединения с сервером");
  }

  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (json as { error?: ApiErrorBody } | null)?.error;
    throw new ApiError(res.status, err?.code ?? "http_error", err?.message ?? `Ошибка ${res.status}`, err?.details);
  }
  return json as T;
}
