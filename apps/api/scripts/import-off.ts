// Импорт товаров, продаваемых в России, из выгрузки Open Food Facts (ТЗ, п. 4.6).
//
// 1. Скачайте выгрузку: https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz (~1,5 ГБ)
//    или openfoodfacts-products.jsonl.gz (~13 ГБ, тот же набор данных)
// 2. npm run import:off -- путь/к/файлу.csv.gz [--country=en:russia]
//
// Данные Open Food Facts распространяются по лицензии ODbL — атрибуция обязательна.
import "dotenv/config";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { assessNutrition, normalizeBarcode } from "@nutribalance/shared";
import { createDb } from "../src/db.ts";
import { mapOffProduct, type OffProduct } from "../src/services/off.client.ts";

const BATCH = 500;
const file = process.argv[2];
const country = process.argv.find((a) => a.startsWith("--country="))?.split("=")[1] ?? "en:russia";
if (!file) {
  console.error("Использование: npm run import:off -- <openfoodfacts-products.jsonl.gz> [--country=en:russia]");
  process.exit(1);
}

const db = createDb(process.env.DATABASE_URL!);
const stats = { read: 0, matched: 0, created: 0, updated: 0, skipped: 0 };

function toData(p: OffProduct, now: Date) {
  return {
    name: p.name ?? `Товар ${p.barcode}`,
    brand: p.brand,
    packageSize: p.packageSize,
    offSyncedAt: now,
    ...(p.nutrients && {
      ...p.nutrients,
      quality: assessNutrition(p.nutrients).quality,
    }),
  };
}

async function flush(batch: OffProduct[]) {
  if (!batch.length) return;
  const now = new Date();
  const existing = await db.product.findMany({
    where: { barcode: { in: batch.map((p) => p.barcode) }, status: "approved", deletedAt: null },
    select: { id: true, barcode: true, source: true },
  });
  const byBarcode = new Map(existing.map((e) => [e.barcode!, e]));

  const toCreate = batch.filter((p) => !byBarcode.has(p.barcode));
  if (toCreate.length) {
    const res = await db.product.createMany({
      data: toCreate.map((p) => ({ ...toData(p, now), barcode: p.barcode, source: "off" as const, status: "approved" as const })),
      skipDuplicates: true,
    });
    stats.created += res.count;
  }
  for (const p of batch) {
    const e = byBarcode.get(p.barcode);
    // Продукты, подтвержденные пользователями или модератором, не перезаписываем
    if (!e || e.source !== "off") {
      if (e) stats.skipped += 1;
      continue;
    }
    await db.product.update({ where: { id: e.id }, data: toData(p, now) });
    stats.updated += 1;
  }
}

const NUTRIMENT_COLUMNS = ["energy-kcal_100g", "energy_100g", "proteins_100g", "fat_100g", "carbohydrates_100g"];

/** Строка CSV-выгрузки (через табуляцию) → объект в формате JSONL/API. */
function parseCsvRow(columns: string[], line: string): Record<string, unknown> {
  const cells = line.split("\t");
  const get = (name: string) => cells[columns.indexOf(name)] ?? "";
  return {
    code: get("code"),
    product_name: get("product_name"),
    generic_name: get("generic_name"),
    brands: get("brands"),
    quantity: get("quantity"),
    countries_tags: get("countries_tags").split(","),
    nutriments: Object.fromEntries(NUTRIMENT_COLUMNS.map((c) => [c, get(c)])),
  };
}

async function main() {
  const lines = createInterface({ input: createReadStream(file!).pipe(createGunzip()), crlfDelay: Infinity });
  const isCsv = /\.csv(\.gz)?$/.test(file!);
  let columns: string[] | null = null;
  let batch: OffProduct[] = [];
  const seen = new Set<string>();

  for await (const line of lines) {
    if (isCsv && !columns) {
      columns = line.split("\t");
      continue;
    }
    stats.read += 1;
    if (stats.read % 200_000 === 0) console.log(`Прочитано ${stats.read}, подходит ${stats.matched}`);
    if (!line.includes(country)) continue; // быстрый отсев до разбора строки
    let raw: Record<string, unknown>;
    try {
      raw = columns ? parseCsvRow(columns, line) : JSON.parse(line);
    } catch {
      continue;
    }
    if (!Array.isArray(raw.countries_tags) || !raw.countries_tags.includes(country)) continue;

    const normalized = normalizeBarcode(String(raw.code ?? ""));
    if (normalized.status !== "ok" || seen.has(normalized.code)) continue;
    const product = mapOffProduct({ ...raw, code: normalized.code });
    if (!product.name && !product.nutrients) continue;

    seen.add(normalized.code);
    stats.matched += 1;
    batch.push(product);
    if (batch.length >= BATCH) {
      await flush(batch);
      batch = [];
    }
  }
  await flush(batch);
  console.log("Готово:", stats);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
