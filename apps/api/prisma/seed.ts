// Начальное наполнение: виды активности, справочник базовых продуктов, администратор (если задан в .env).
import "dotenv/config";
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { createDb } from "../src/db.ts";
import { ACTIVITY_TYPES, RUSSIAN_PRODUCTS, type BaseProduct } from "./seed-data.ts";

const db = createDb(process.env.DATABASE_URL!);

/** Справочник: USDA FoodData Central (общественное достояние) с русскими названиями + российские продукты. */
function baseProducts(): BaseProduct[] {
  const usda = JSON.parse(readFileSync(new URL("./base-products-usda.json", import.meta.url), "utf-8")) as (BaseProduct & {
    category: string;
    fdcId: number;
  })[];
  const byName = new Map<string, BaseProduct>();
  for (const { name, kcal, protein, fat, carbs, pieceWeightG } of usda) {
    byName.set(name, { name, kcal, protein, fat, carbs, pieceWeightG });
  }
  for (const p of RUSSIAN_PRODUCTS) byName.set(p.name, p);
  return [...byName.values()];
}

async function main() {
  for (const [i, t] of ACTIVITY_TYPES.entries()) {
    const data = { name: t.name, metLight: t.met[0], metModerate: t.met[1], metHigh: t.met[2], sortOrder: i };
    await db.activityType.upsert({ where: { id: t.id }, create: { id: t.id, ...data }, update: data });
  }

  const products = baseProducts();
  const existing = new Map(
    (await db.product.findMany({ where: { source: "base" }, select: { id: true, name: true } })).map((p) => [p.name, p.id]),
  );
  let created = 0;
  for (const p of products) {
    // Справочные значения: расхождение с 4·Б + 9·Ж + 4·У здесь объясняется клетчаткой, спиртом или кислотами
    const data = { ...p, pieceWeightG: p.pieceWeightG ?? null, quality: "ok" as const, deletedAt: null };
    const id = existing.get(p.name);
    if (id) {
      await db.product.update({ where: { id }, data });
    } else {
      await db.product.create({ data: { ...data, source: "base", status: "approved" } });
      created += 1;
    }
  }

  // Базовые продукты, которых больше нет в справочнике, скрываем (история дневника не меняется)
  const names = new Set(products.map((p) => p.name));
  const stale = [...existing].filter(([name]) => !names.has(name)).map(([, id]) => id);
  if (stale.length) await db.product.updateMany({ where: { id: { in: stale } }, data: { deletedAt: new Date() } });

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    await db.user.upsert({
      where: { email },
      create: { email, passwordHash: await bcrypt.hash(password, 10), role: "admin", consentAt: new Date() },
      update: { role: "admin" },
    });
    console.log(`Администратор: ${email}`);
  }

  console.log(
    `Видов активности: ${ACTIVITY_TYPES.length}; базовых продуктов: ${products.length} (новых ${created}, скрыто устаревших ${stale.length})`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
