import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import type { OffClient } from "./services/off.client.ts";
import type { LoginLimiter } from "./services/login-limiter.ts";

/** Зависимости приложения; в тестах подменяются (часы, Open Food Facts). */
export interface Deps {
  db: Db;
  config: Pick<Config, "JWT_SECRET">;
  off: OffClient;
  loginLimiter: LoginLimiter;
  now: () => Date;
}
