// Показ приложения удаленно, без общей сети Wi-Fi: npm run demo:remote
//
// 1. Запускает сервер API на порту 3100 (если он еще не запущен).
// 2. Открывает к нему публичный туннель Cloudflare (адрес *.trycloudflare.com, без регистрации).
// 3. Запускает Expo через туннель с этим адресом API — QR-код открывается в Expo Go из любой сети.
//
// Нужны: запущенный Docker с базой (npm run db:up) и cloudflared (winget install Cloudflare.cloudflared).
// Компьютер должен оставаться включенным; адрес туннеля меняется при каждом запуске.
import { spawn, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";

// Отдельный порт, чтобы не конфликтовать с обычным запуском (npm run api:dev) и другими проектами на 3000
const API_PORT = Number(process.env.DEMO_API_PORT ?? 3100);
const EXPO_PORT = 8088;
const children = [];

const log = (msg) => console.log(`\x1b[32m[demo]\x1b[0m ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Отвечает именно сервер NutriBalance (а не другое приложение на том же порту). */
async function isHealthy(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return false;
    const body = await res.json().catch(() => null);
    return body?.status === "ok";
  } catch {
    return false;
  }
}

async function waitFor(check, timeoutMs, what) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await sleep(1500);
  }
  throw new Error(`Не дождались: ${what}`);
}

function run(command, args, options = {}) {
  const child = spawn(command, args, { shell: process.platform === "win32", ...options });
  children.push(child);
  return child;
}

function findCloudflared() {
  const candidates = ["C:\\Program Files (x86)\\cloudflared\\cloudflared.exe", "C:\\Program Files\\cloudflared\\cloudflared.exe"];
  for (const c of candidates) if (existsSync(c)) return c;
  try {
    execFileSync("cloudflared", ["--version"], { stdio: "ignore" });
    return "cloudflared";
  } catch {
    throw new Error("cloudflared не найден. Установите: winget install Cloudflare.cloudflared");
  }
}

function stopAll() {
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    try {
      // На Windows нужно завершить все дерево процессов (npm → node → tsx)
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      else child.kill("SIGTERM");
    } catch {
      // процесс уже завершился
    }
  }
}

process.on("SIGINT", () => {
  stopAll();
  process.exit(0);
});
process.on("exit", stopAll);

async function main() {
  const localHealth = `http://localhost:${API_PORT}/api/v1/health`;
  if (await isHealthy(localHealth)) {
    log(`Сервер API уже запущен на порту ${API_PORT}`);
  } else {
    log("Запускаю сервер API…");
    // Без режима слежения: tsx watch не стартует без интерактивного терминала
    const api = run("npm", ["run", "serve", "-w", "@nutribalance/api"], {
      stdio: ["ignore", "ignore", "inherit"],
      env: { ...process.env, PORT: String(API_PORT) },
    });
    api.on("exit", (code) => code && log(`Сервер API остановился (код ${code}). Запущен ли Docker с базой?`));
    await waitFor(() => isHealthy(localHealth), 60_000, "запуск сервера API (проверьте Docker: npm run db:up)");
    log("Сервер API запущен");
  }

  log("Открываю туннель Cloudflare к серверу…");
  const tunnel = spawn(findCloudflared(), ["tunnel", "--no-autoupdate", "--url", `http://localhost:${API_PORT}`]);
  children.push(tunnel);
  const tunnelUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Туннель Cloudflare не выдал адрес за 60 секунд")), 60_000);
    for (const stream of [tunnel.stdout, tunnel.stderr]) {
      createInterface({ input: stream }).on("line", (line) => {
        const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(line);
        if (m) {
          clearTimeout(timer);
          resolve(m[0]);
        }
      });
    }
    tunnel.on("exit", (code) => reject(new Error(`cloudflared завершился с кодом ${code}`)));
  });
  const apiUrl = `${tunnelUrl}/api/v1`;
  log(`Адрес туннеля: ${tunnelUrl}`);
  await waitFor(() => isHealthy(`${apiUrl}/health`), 90_000, "доступность туннеля из интернета");
  log("Сервер доступен из интернета");

  log("Запускаю Expo через туннель (первый запуск может занять минуту)…");
  const expo = run("npx", ["expo", "start", "--tunnel", "--port", String(EXPO_PORT)], {
    cwd: new URL("../apps/mobile/", import.meta.url),
    stdio: "inherit",
    env: { ...process.env, EXPO_PUBLIC_API_URL: apiUrl },
  });
  expo.on("exit", (code) => {
    log(`Expo завершился (код ${code ?? 0})`);
    stopAll();
    process.exit(code ?? 0);
  });
  log("Когда появится QR-код: iPhone — отсканируйте камерой, Android — сканером в Expo Go.");
  log("Остановить все: Ctrl+C");
}

main().catch((e) => {
  console.error(`\x1b[31m[demo]\x1b[0m ${e.message}`);
  stopAll();
  process.exit(1);
});
