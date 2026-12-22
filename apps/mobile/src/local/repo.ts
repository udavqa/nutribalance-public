// Чтение и запись локальной базы.
import type { IsoDate } from "@nutribalance/shared";
import type { Activity, DiaryEntry, Product, WaterEntry, WeightEntry } from "@/api/types";
import { getDb } from "./db";

// --- Ключ-значение (профиль, справочники, настройки) ---

export async function getKv<T>(key: string): Promise<T | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM kv WHERE key = ?", key);
  return row ? (JSON.parse(row.value) as T) : null;
}

export async function setKv(key: string, value: unknown) {
  const db = await getDb();
  await db.runAsync("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)", key, JSON.stringify(value));
}

// --- Очередь неотправленных изменений ---

export interface OutboxItem {
  seq: number;
  method: "POST" | "PATCH" | "DELETE";
  path: string;
  body: string | null;
  record_id: string | null;
  attempts: number;
}

export async function enqueue(item: { method: OutboxItem["method"]; path: string; body?: unknown; recordId?: string }) {
  const db = await getDb();
  await db.runAsync(
    "INSERT INTO outbox (method, path, body, record_id, created_at) VALUES (?, ?, ?, ?, ?)",
    item.method,
    item.path,
    item.body === undefined ? null : JSON.stringify(item.body),
    item.recordId ?? null,
    new Date().toISOString(),
  );
}

export async function outboxItems(): Promise<OutboxItem[]> {
  const db = await getDb();
  return db.getAllAsync<OutboxItem>("SELECT * FROM outbox WHERE paused_for IS NULL ORDER BY seq");
}

export async function removeOutboxItem(seq: number) {
  const db = await getDb();
  await db.runAsync("DELETE FROM outbox WHERE seq = ? AND paused_for IS NULL", seq);
}

export async function bumpOutboxAttempt(seq: number) {
  const db = await getDb();
  await db.runAsync("UPDATE outbox SET attempts = attempts + 1 WHERE seq = ? AND paused_for IS NULL", seq);
}

export async function pendingCount(): Promise<number> {
  const db = await getDb();
  return (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM outbox WHERE paused_for IS NULL"))?.n ?? 0;
}

async function pendingRecordIds(): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ record_id: string }>(
    "SELECT record_id FROM outbox WHERE paused_for IS NULL AND record_id IS NOT NULL",
  );
  return new Set(rows.map((r) => r.record_id));
}

// --- Дневник ---

interface EntryRow {
  id: string;
  date: string;
  meal_type: DiaryEntry["mealType"];
  product_id: string | null;
  name: string;
  quantity: number;
  unit: DiaryEntry["unit"];
  grams: number;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  updated_at: string;
}

const toEntry = (r: EntryRow): DiaryEntry => ({
  id: r.id,
  date: r.date,
  mealType: r.meal_type,
  productId: r.product_id,
  name: r.name,
  quantity: r.quantity,
  unit: r.unit,
  grams: r.grams,
  kcal: r.kcal,
  protein: r.protein,
  fat: r.fat,
  carbs: r.carbs,
  updatedAt: r.updated_at,
});

export async function entriesOn(date: IsoDate): Promise<DiaryEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<EntryRow>(
    "SELECT * FROM entries WHERE date = ? AND deleted = 0 ORDER BY updated_at",
    date,
  );
  return rows.map(toEntry);
}

export async function getEntry(id: string): Promise<DiaryEntry | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<EntryRow>("SELECT * FROM entries WHERE id = ? AND deleted = 0", id);
  return row ? toEntry(row) : null;
}

export async function putEntry(e: DiaryEntry) {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO entries
      (id, date, meal_type, product_id, name, quantity, unit, grams, kcal, protein, fat, carbs, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    e.id,
    e.date,
    e.mealType,
    e.productId,
    e.name,
    e.quantity,
    e.unit,
    e.grams,
    e.kcal,
    e.protein,
    e.fat,
    e.carbs,
    e.updatedAt,
  );
}

export async function markDeleted(table: "entries" | "water" | "activities" | "weights", id: string) {
  const db = await getDb();
  await db.runAsync(`UPDATE ${table} SET deleted = 1 WHERE id = ?`, id);
}

/** Даты, в которые есть записи о еде (для стрика без сети). */
export async function loggedDates(): Promise<IsoDate[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ date: string }>("SELECT DISTINCT date FROM entries WHERE deleted = 0");
  return rows.map((r) => r.date);
}

// --- Вода, активность, вес ---

export async function waterOn(date: IsoDate): Promise<WaterEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; date: string; amount_ml: number; logged_at: string }>(
    "SELECT * FROM water WHERE date = ? AND deleted = 0 ORDER BY logged_at",
    date,
  );
  return rows.map((r) => ({ id: r.id, date: r.date, amountMl: r.amount_ml, loggedAt: r.logged_at }));
}

export async function putWater(w: WaterEntry) {
  const db = await getDb();
  await db.runAsync(
    "INSERT OR REPLACE INTO water (id, date, amount_ml, logged_at, deleted) VALUES (?, ?, ?, ?, 0)",
    w.id,
    w.date,
    w.amountMl,
    w.loggedAt,
  );
}

interface ActivityRow {
  id: string;
  date: string;
  activity_type_id: string;
  name: string;
  intensity: Activity["intensity"];
  duration_min: number;
  kcal: number;
  updated_at: string;
}

export async function activitiesOn(date: IsoDate): Promise<Activity[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<ActivityRow>(
    "SELECT * FROM activities WHERE date = ? AND deleted = 0 ORDER BY updated_at",
    date,
  );
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    activityTypeId: r.activity_type_id,
    name: r.name,
    intensity: r.intensity,
    durationMin: r.duration_min,
    kcal: r.kcal,
    updatedAt: r.updated_at,
  }));
}

export async function putActivity(a: Activity) {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO activities
      (id, date, activity_type_id, name, intensity, duration_min, kcal, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    a.id,
    a.date,
    a.activityTypeId,
    a.name,
    a.intensity,
    a.durationMin,
    a.kcal,
    a.updatedAt,
  );
}

/** Последний вес не позже даты (или самый поздний). */
export async function latestWeight(date?: IsoDate): Promise<number | null> {
  const db = await getDb();
  const row = date
    ? await db.getFirstAsync<{ weight_kg: number }>(
        "SELECT weight_kg FROM weights WHERE deleted = 0 AND date <= ? ORDER BY date DESC, created_at DESC LIMIT 1",
        date,
      )
    : await db.getFirstAsync<{ weight_kg: number }>(
        "SELECT weight_kg FROM weights WHERE deleted = 0 ORDER BY date DESC, created_at DESC LIMIT 1",
      );
  return row?.weight_kg ?? null;
}

/** Взвешивания, новые сверху. */
export async function weightEntries(limit = 60): Promise<WeightEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; date: string; weight_kg: number }>(
    "SELECT id, date, weight_kg FROM weights WHERE deleted = 0 ORDER BY date DESC, created_at DESC LIMIT ?",
    limit,
  );
  return rows.map((r) => ({ id: r.id, date: r.date, weightKg: r.weight_kg }));
}

export async function putWeight(w: WeightEntry) {
  const db = await getDb();
  await db.runAsync(
    "INSERT OR REPLACE INTO weights (id, date, weight_kg, created_at, deleted) VALUES (?, ?, ?, ?, 0)",
    w.id,
    w.date,
    w.weightKg,
    new Date().toISOString(),
  );
}

// --- Замена данных дня данными сервера (кроме записей с неотправленными изменениями) ---

export async function replaceDay(
  date: IsoDate,
  data: { entries: DiaryEntry[]; water: WaterEntry[]; activities: Activity[] },
) {
  const db = await getDb();
  const pending = await pendingRecordIds();
  const keep = (id: string) => pending.has(id);
  await db.withTransactionAsync(async () => {
    for (const table of ["entries", "water", "activities"] as const) {
      const rows = await db.getAllAsync<{ id: string }>(`SELECT id FROM ${table} WHERE date = ?`, date);
      for (const r of rows) if (!keep(r.id)) await db.runAsync(`DELETE FROM ${table} WHERE id = ?`, r.id);
    }
    for (const e of data.entries) if (!keep(e.id)) await putEntry(e);
    for (const w of data.water) if (!keep(w.id)) await putWater(w);
    for (const a of data.activities) if (!keep(a.id)) await putActivity(a);
  });
}

export async function replaceWeights(entries: WeightEntry[]) {
  const db = await getDb();
  const pending = await pendingRecordIds();
  await db.withTransactionAsync(async () => {
    const rows = await db.getAllAsync<{ id: string }>("SELECT id FROM weights");
    for (const r of rows) if (!pending.has(r.id)) await db.runAsync("DELETE FROM weights WHERE id = ?", r.id);
    for (const w of entries) if (!pending.has(w.id)) await putWeight(w);
  });
}

// --- Кэш продуктов: для поиска и сканирования без сети ---

export async function cacheProducts(products: Product[], opts: { used?: boolean; favorite?: boolean } = {}) {
  const db = await getDb();
  const now = new Date().toISOString();
  for (const p of products) {
    await db.runAsync(
      `INSERT INTO products (id, name, barcode, json, favorite, used_at, cached_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, barcode = excluded.barcode, json = excluded.json,
         cached_at = excluded.cached_at,
         favorite = COALESCE(?, products.favorite),
         used_at = COALESCE(excluded.used_at, products.used_at)`,
      p.id,
      p.name,
      p.barcode,
      JSON.stringify(p),
      opts.favorite ? 1 : 0,
      opts.used ? now : null,
      now,
      opts.favorite === undefined ? null : opts.favorite ? 1 : 0,
    );
  }
}

export async function setFavoriteLocal(productIds: string[]) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE products SET favorite = 0");
    for (const id of productIds) await db.runAsync("UPDATE products SET favorite = 1 WHERE id = ?", id);
  });
}

export async function cachedProduct(id: string): Promise<Product | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ json: string }>("SELECT json FROM products WHERE id = ?", id);
  return row ? (JSON.parse(row.json) as Product) : null;
}

export async function cachedByBarcode(barcode: string): Promise<Product | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ json: string }>(
    "SELECT json FROM products WHERE barcode = ? ORDER BY cached_at DESC LIMIT 1",
    barcode,
  );
  return row ? (JSON.parse(row.json) as Product) : null;
}

export async function searchCached(q: string): Promise<Product[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ json: string; name: string }>(
    "SELECT json, name FROM products ORDER BY used_at DESC LIMIT 500",
  );
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return rows
    .filter((r) => terms.every((t) => r.name.toLowerCase().includes(t)))
    .slice(0, 30)
    .map((r) => JSON.parse(r.json) as Product);
}

export async function recentCached(): Promise<Product[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ json: string }>(
    "SELECT json FROM products WHERE used_at IS NOT NULL ORDER BY used_at DESC LIMIT 20",
  );
  return rows.map((r) => JSON.parse(r.json) as Product);
}

export async function favoritesCached(): Promise<Product[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ json: string }>("SELECT json FROM products WHERE favorite = 1 ORDER BY name");
  return rows.map((r) => JSON.parse(r.json) as Product);
}
