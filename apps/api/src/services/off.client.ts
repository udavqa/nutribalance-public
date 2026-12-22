// Клиент Open Food Facts (ТЗ, п. 4.6): не более 15 запросов в минуту, свой User-Agent, таймаут 3 с.
import type { Nutrients } from "@nutribalance/shared";

export const OFF_REQUESTS_PER_MINUTE = 15;
export const OFF_TIMEOUT_MS = 3000;
const KJ_PER_KCAL = 4.184;
const FIELDS = "code,product_name,product_name_ru,generic_name,generic_name_ru,brands,nutriments,quantity,serving_size";

export interface OffProduct {
  barcode: string;
  name: string | null;
  brand: string | null;
  /** null — в OFF нет полного набора КБЖУ на 100 г */
  nutrients: Nutrients | null;
  packageSize: string | null;
}

export type OffLookup =
  | { status: "found"; product: OffProduct }
  | { status: "not_found" }
  | { status: "unavailable" };

export interface OffClient {
  fetchProduct(barcode: string): Promise<OffLookup>;
}

function toNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const ENTITIES: Record<string, string> = { "&quot;": '"', "&amp;": "&", "&#39;": "'", "&apos;": "'", "&lt;": "<", "&gt;": ">" };

/** Строка без пробелов по краям; в выгрузке OFF кавычки иногда записаны HTML-сущностями. */
function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const s = value.replace(/&(quot|amp|#39|apos|lt|gt);/g, (m) => ENTITIES[m] ?? m).trim();
  return s || null;
}

/** Товар OFF (из API или строки выгрузки JSONL) → наш формат. */
export function mapOffProduct(raw: Record<string, unknown>): OffProduct {
  const n = (raw.nutriments ?? {}) as Record<string, unknown>;
  const kj = toNumber(n["energy_100g"]);
  const kcal = toNumber(n["energy-kcal_100g"]) ?? (kj != null ? kj / KJ_PER_KCAL : null);
  const protein = toNumber(n["proteins_100g"]);
  const fat = toNumber(n["fat_100g"]);
  const carbs = toNumber(n["carbohydrates_100g"]);
  // В OFF встречаются ошибки ввода (калорийность в миллионах, отрицательные значения) — такие КБЖУ не берем
  const complete =
    kcal != null &&
    protein != null &&
    fat != null &&
    carbs != null &&
    kcal >= 0 &&
    kcal <= 1000 &&
    [protein, fat, carbs].every((v) => v >= 0 && v <= 100);

  return {
    barcode: String(raw.code ?? ""),
    name:
      text(raw.product_name_ru) ?? text(raw.product_name) ?? text(raw.generic_name_ru) ?? text(raw.generic_name),
    brand: text(String(raw.brands ?? "").split(",")[0]),
    nutrients: complete ? { kcal: kcal!, protein: protein!, fat: fat!, carbs: carbs! } : null,
    packageSize: text(raw.quantity),
  };
}

/** Скользящее окно: не больше `limit` запросов за минуту. */
export function createRateLimiter(limit: number, now: () => number = Date.now) {
  const calls: number[] = [];
  return {
    tryAcquire(): boolean {
      const t = now();
      while (calls.length && t - calls[0]! >= 60_000) calls.shift();
      if (calls.length >= limit) return false;
      calls.push(t);
      return true;
    },
  };
}

export function createOffClient(opts: {
  baseUrl: string;
  userAgent: string;
  fetchImpl?: typeof fetch;
}): OffClient {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const limiter = createRateLimiter(OFF_REQUESTS_PER_MINUTE);

  return {
    async fetchProduct(barcode) {
      // Лимит исчерпан — считаем сервис недоступным, а не ждем (пользователь получит форму создания)
      if (!limiter.tryAcquire()) return { status: "unavailable" };
      try {
        const res = await fetchImpl(`${opts.baseUrl}/api/v2/product/${encodeURIComponent(barcode)}?fields=${FIELDS}`, {
          headers: { "User-Agent": opts.userAgent, Accept: "application/json" },
          signal: AbortSignal.timeout(OFF_TIMEOUT_MS),
        });
        if (res.status === 404) return { status: "not_found" };
        if (!res.ok) return { status: "unavailable" };
        const body = (await res.json()) as { status?: number; product?: Record<string, unknown> };
        if (body.status !== 1 || !body.product) return { status: "not_found" };
        return { status: "found", product: mapOffProduct({ code: barcode, ...body.product }) };
      } catch {
        return { status: "unavailable" };
      }
    },
  };
}
