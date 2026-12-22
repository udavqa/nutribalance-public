// Дневник питания (ФТ.02, ФТ.03). Записи создаются с UUID клиента — повторная отправка из офлайн-очереди
// не создает дубликатов; при конфликте сохраняется более поздняя версия.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  currentStreak,
  diaryCopySchema,
  diaryEntryCreateSchema,
  diaryEntryUpdateSchema,
  portionGrams,
  progressStatus,
  scaleNutrients,
  summarizeDay,
  type IsoDate,
  type Nutrients,
} from "@nutribalance/shared";
import type { Deps } from "../deps.ts";
import type { DiaryEntry } from "../generated/prisma/client.ts";
import { fromIsoDate, num, toIsoDate } from "../lib/convert.ts";
import { conflict, notFound, unprocessable } from "../lib/http.ts";
import { getVisibleProduct, perHundred } from "./products.service.ts";
import { assertNotFuture, loadUserNorms, userToday } from "./profile.service.ts";

type CreateInput = z.output<typeof diaryEntryCreateSchema>;
type UpdateInput = z.output<typeof diaryEntryUpdateSchema>;
type CopyInput = z.output<typeof diaryCopySchema>;

const QUICK_NAME = "Быстрое добавление";

export function serializeEntry(e: DiaryEntry) {
  return {
    id: e.id,
    date: toIsoDate(e.date),
    mealType: e.mealType,
    productId: e.productId,
    name: e.name,
    quantity: num(e.quantity),
    unit: e.unit,
    grams: num(e.grams),
    kcal: num(e.kcal),
    protein: num(e.protein),
    fat: num(e.fat),
    carbs: num(e.carbs),
    updatedAt: e.updatedAt.toISOString(),
  };
}

const entryNutrients = (e: DiaryEntry): Nutrients => ({
  kcal: num(e.kcal),
  protein: num(e.protein),
  fat: num(e.fat),
  carbs: num(e.carbs),
});

async function buildEntryData(deps: Deps, userId: string, input: CreateInput) {
  if (input.quick) {
    const { name, ...nutrients } = input.quick;
    return {
      productId: null,
      name: name || QUICK_NAME,
      quantity: 1,
      unit: "pcs" as const,
      grams: 0,
      ...nutrients,
    };
  }
  if (input.copyFromEntryId) {
    const source = await findOwnEntry(deps, userId, input.copyFromEntryId);
    if (source.deletedAt || source.productId !== input.productId) throw notFound("Исходная запись не найдена");
    return {
      productId: source.productId,
      name: source.name,
      quantity: source.quantity,
      unit: source.unit,
      grams: source.grams,
      ...entryNutrients(source),
    };
  }
  const product = await getVisibleProduct(deps, userId, input.productId!);
  const per100 = input.per100Override ?? perHundred(product);
  if (!per100) throw unprocessable("У продукта нет данных о пищевой ценности", "product_incomplete");
  const grams = toGrams(input.quantity!, input.unit!, num(product.pieceWeightG));
  return {
    productId: product.id,
    name: product.brand ? `${product.name} (${product.brand})` : product.name,
    quantity: input.quantity!,
    unit: input.unit!,
    grams,
    ...scaleNutrients(per100, grams),
  };
}

function toGrams(quantity: number, unit: "g" | "ml" | "pcs", pieceWeightG: number | null) {
  if (unit === "pcs" && !pieceWeightG) {
    throw unprocessable("Для продукта не задан вес одной штуки — укажите вес в граммах", "piece_weight_missing");
  }
  return portionGrams(quantity, unit, pieceWeightG);
}

async function findOwnEntry(deps: Deps, userId: string, id: string) {
  const entry = await deps.db.diaryEntry.findUnique({ where: { id } });
  if (!entry || entry.userId !== userId) throw notFound("Запись не найдена");
  return entry;
}

/** Создание записи; повторная отправка с тем же id обновляет запись, если версия клиента новее. */
export async function createEntry(deps: Deps, userId: string, input: CreateInput) {
  assertNotFuture(input.date, await userToday(deps, userId));
  const updatedAt = input.updatedAt ? new Date(input.updatedAt) : deps.now();

  const existing = await deps.db.diaryEntry.findUnique({ where: { id: input.id } });
  if (existing && existing.userId !== userId) throw conflict("Запись с таким идентификатором уже существует");
  if (existing && (existing.deletedAt || existing.updatedAt >= updatedAt)) {
    return { entry: serializeEntry(existing), created: false };
  }

  const data = {
    ...(await buildEntryData(deps, userId, input)),
    date: fromIsoDate(input.date),
    mealType: input.mealType,
    updatedAt,
  };
  const entry = existing
    ? await deps.db.diaryEntry.update({ where: { id: input.id }, data })
    : await deps.db.diaryEntry.create({ data: { ...data, id: input.id, userId } });
  return { entry: serializeEntry(entry), created: !existing };
}

/** Изменение порции: КБЖУ пересчитываются из снимка записи, а не из текущих данных продукта. */
export async function updateEntry(deps: Deps, userId: string, id: string, input: UpdateInput) {
  const entry = await findOwnEntry(deps, userId, id);
  if (entry.deletedAt) throw notFound("Запись удалена");
  const updatedAt = input.updatedAt ? new Date(input.updatedAt) : deps.now();
  if (entry.updatedAt > updatedAt) return serializeEntry(entry);

  const data: Record<string, unknown> = { updatedAt };
  if (input.mealType) data.mealType = input.mealType;

  if (input.quantity !== undefined || input.unit !== undefined) {
    const quantity = input.quantity ?? num(entry.quantity);
    const unit = input.unit ?? entry.unit;
    const isQuick = num(entry.grams) === 0;
    let ratio: number;
    let grams = 0;
    if (isQuick) {
      ratio = quantity / num(entry.quantity);
    } else {
      const product = entry.productId ? await deps.db.product.findUnique({ where: { id: entry.productId } }) : null;
      const pieceWeight = product ? num(product.pieceWeightG) : null;
      grams = toGrams(quantity, unit, unit === "pcs" ? pieceWeight : null);
      ratio = grams / num(entry.grams);
    }
    const old = entryNutrients(entry);
    Object.assign(data, {
      quantity,
      unit: isQuick ? entry.unit : unit,
      grams,
      kcal: old.kcal * ratio,
      protein: old.protein * ratio,
      fat: old.fat * ratio,
      carbs: old.carbs * ratio,
    });
  }
  const updated = await deps.db.diaryEntry.update({ where: { id }, data });
  return serializeEntry(updated);
}

export async function deleteEntry(deps: Deps, userId: string, id: string) {
  const entry = await findOwnEntry(deps, userId, id);
  if (!entry.deletedAt) {
    await deps.db.diaryEntry.update({ where: { id }, data: { deletedAt: deps.now() } });
  }
}

export async function listEntries(deps: Deps, userId: string, date: IsoDate) {
  const entries = await deps.db.diaryEntry.findMany({
    where: { userId, date: fromIsoDate(date), deletedAt: null },
    orderBy: { createdAt: "asc" },
  });
  return entries.map(serializeEntry);
}

export async function copyMeal(deps: Deps, userId: string, input: CopyInput) {
  assertNotFuture(input.toDate, await userToday(deps, userId));
  const source = await deps.db.diaryEntry.findMany({
    where: { userId, date: fromIsoDate(input.fromDate), mealType: input.fromMeal, deletedAt: null },
    orderBy: { createdAt: "asc" },
  });
  if (!source.length) throw notFound("В выбранном приеме пищи нет записей");
  const now = deps.now();
  const copies = await deps.db.$transaction(
    source.map((e) =>
      deps.db.diaryEntry.create({
        data: {
          id: randomUUID(),
          userId,
          date: fromIsoDate(input.toDate),
          mealType: input.toMeal,
          productId: e.productId,
          name: e.name,
          quantity: e.quantity,
          unit: e.unit,
          grams: e.grams,
          kcal: e.kcal,
          protein: e.protein,
          fat: e.fat,
          carbs: e.carbs,
          updatedAt: now,
        },
      }),
    ),
  );
  return copies.map(serializeEntry);
}

/** Итоги дня для главного экрана: съедено, сожжено, осталось, БЖУ, вода и цвета шкал. */
export async function daySummary(deps: Deps, userId: string, date: IsoDate) {
  const today = await userToday(deps, userId);
  const { norms, goal, countActivity, glassMl } = await loadUserNorms(deps, userId, today);
  const day = fromIsoDate(date);
  const [entries, activities, water, loggedDays] = await Promise.all([
    deps.db.diaryEntry.findMany({ where: { userId, date: day, deletedAt: null } }),
    deps.db.activity.findMany({ where: { userId, date: day, deletedAt: null }, select: { kcal: true } }),
    deps.db.waterEntry.findMany({ where: { userId, date: day, deletedAt: null }, select: { amountMl: true } }),
    loggedDates(deps, userId),
  ]);

  const summary = summarizeDay({
    entries: entries.map(entryNutrients),
    activityKcal: activities.map((a) => num(a.kcal)),
    waterMl: water.map((w) => w.amountMl),
    normKcal: norms.kcal,
    countActivity,
  });
  const targets = { kcal: summary.targetKcal, protein: norms.protein, fat: norms.fat, carbs: norms.carbs };
  return {
    date,
    ...summary,
    targets,
    waterTargetMl: norms.waterMl,
    glassMl,
    status: {
      kcal: progressStatus("kcal", summary.eaten.kcal, targets.kcal, goal),
      protein: progressStatus("protein", summary.eaten.protein, targets.protein, goal),
      fat: progressStatus("fat", summary.eaten.fat, targets.fat, goal),
      carbs: progressStatus("carbs", summary.eaten.carbs, targets.carbs, goal),
    },
    streak: currentStreak(loggedDays, today),
  };
}

/** Даты, в которые есть хотя бы одна запись о приеме пищи (для стрика). */
export async function loggedDates(deps: Deps, userId: string): Promise<IsoDate[]> {
  const rows = await deps.db.diaryEntry.findMany({
    where: { userId, deletedAt: null },
    select: { date: true },
    distinct: ["date"],
    orderBy: { date: "desc" },
    take: 1000,
  });
  return rows.map((r) => toIsoDate(r.date));
}
