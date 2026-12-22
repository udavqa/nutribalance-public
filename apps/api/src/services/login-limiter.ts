// Ограничение попыток входа (ТЗ, раздел 3): после 5 неудачных попыток подряд — блокировка на 15 минут.

export const MAX_FAILED_LOGINS = 5;
export const LOGIN_LOCK_MS = 15 * 60 * 1000;

export interface LoginLimiter {
  /** Сколько миллисекунд осталось до разблокировки (0 — вход разрешен). */
  lockedFor(key: string): number;
  fail(key: string): void;
  succeed(key: string): void;
}

export function createLoginLimiter(now: () => Date = () => new Date()): LoginLimiter {
  const state = new Map<string, { failures: number; lockedUntil: number }>();

  return {
    lockedFor(key) {
      const s = state.get(key);
      if (!s) return 0;
      const left = s.lockedUntil - now().getTime();
      if (left > 0) return left;
      if (s.lockedUntil) state.delete(key);
      return 0;
    },
    fail(key) {
      const s = state.get(key) ?? { failures: 0, lockedUntil: 0 };
      s.failures += 1;
      if (s.failures >= MAX_FAILED_LOGINS) s.lockedUntil = now().getTime() + LOGIN_LOCK_MS;
      state.set(key, s);
    },
    succeed(key) {
      state.delete(key);
    },
  };
}
