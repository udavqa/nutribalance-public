import "dotenv/config";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createDb } from "./db.ts";
import { createLoginLimiter } from "./services/login-limiter.ts";
import { createOffClient } from "./services/off.client.ts";

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
const app = createApp(
  {
    db,
    config,
    off: createOffClient({ baseUrl: config.OFF_BASE_URL, userAgent: config.OFF_USER_AGENT }),
    loginLimiter: createLoginLimiter(),
    now: () => new Date(),
  },
  { corsOrigins: config.CORS_ORIGINS },
);

const server = app.listen(config.PORT, () => {
  console.log(`NutriBalance API: http://localhost:${config.PORT}/api/v1`);
});

async function shutdown() {
  server.close();
  await db.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
