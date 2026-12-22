import "dotenv/config";
import { execSync } from "node:child_process";

/** Применяет миграции к тестовой базе перед запуском тестов. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Не задан TEST_DATABASE_URL (см. .env.example)");
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: url },
    stdio: ["ignore", "ignore", "inherit"],
  });
}
