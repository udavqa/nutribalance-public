// Локальная база SQLite (ТЗ, п. 4.7): кэш дневника, продуктов и очередь неотправленных изменений.
import * as SQLite from "expo-sqlite";
import type { ProfileResponse } from "@/api/types";

const MIGRATIONS: string[] = [
  `
  CREATE TABLE entries (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    meal_type TEXT NOT NULL,
    product_id TEXT,
    name TEXT NOT NULL,
    quantity REAL NOT NULL,
    unit TEXT NOT NULL,
    grams REAL NOT NULL,
    kcal REAL NOT NULL,
    protein REAL NOT NULL,
    fat REAL NOT NULL,
    carbs REAL NOT NULL,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX entries_date ON entries(date);

  CREATE TABLE water (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    amount_ml INTEGER NOT NULL,
    logged_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX water_date ON water(date);

  CREATE TABLE activities (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    activity_type_id TEXT NOT NULL,
    name TEXT NOT NULL,
    intensity TEXT NOT NULL,
    duration_min INTEGER NOT NULL,
    kcal REAL NOT NULL,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX activities_date ON activities(date);

  CREATE TABLE weights (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    weight_kg REAL NOT NULL,
    created_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE products (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    barcode TEXT,
    json TEXT NOT NULL,
    favorite INTEGER NOT NULL DEFAULT 0,
    used_at TEXT,
    cached_at TEXT NOT NULL
  );
  CREATE INDEX products_barcode ON products(barcode);

  CREATE TABLE kv (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  CREATE TABLE outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    body TEXT,
    record_id TEXT,
    created_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0
  );
  `,
  `ALTER TABLE outbox ADD COLUMN paused_for TEXT;`,
];

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrate(db: SQLite.SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]!);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
    version += 1;
  }
}

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync("nutribalance.db");
    await db.execAsync("PRAGMA journal_mode = WAL");
    await migrate(db);
    return db;
  })();
  return dbPromise;
}

/** Смена аккаунта. Отложенные запросы доступны только после входа их владельца. */
export async function clearLocalData(options: { restore?: ProfileResponse; deleteFor?: string } = {}) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    // У старых установок идентификатор владельца есть только в сохранённом профиле.
    const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM kv WHERE key = 'profile'");
    const owner = row && (JSON.parse(row.value) as ProfileResponse).user.id;
    if (owner) {
      await db.runAsync("UPDATE outbox SET paused_for = ? WHERE paused_for IS NULL", owner);
    } else if (await db.getFirstAsync("SELECT 1 FROM outbox WHERE paused_for IS NULL LIMIT 1")) {
      throw new Error("Не удалось определить владельца неотправленных записей.");
    }
    if (options.deleteFor) await db.runAsync("DELETE FROM outbox WHERE paused_for = ?", options.deleteFor);
    await db.execAsync(
      "DELETE FROM entries; DELETE FROM water; DELETE FROM activities; DELETE FROM weights; DELETE FROM products; DELETE FROM kv;",
    );
    if (options.restore) {
      await db.runAsync("INSERT INTO kv (key, value) VALUES ('profile', ?)", JSON.stringify(options.restore));
      await db.runAsync("UPDATE outbox SET paused_for = NULL WHERE paused_for = ?", options.restore.user.id);
    }
  });
}
