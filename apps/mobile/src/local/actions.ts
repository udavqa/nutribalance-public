// Изменения дневника, воды, активности и веса: сначала в локальную базу и очередь, затем на сервер.
import * as Crypto from "expo-crypto";
import {
  activityKcal,
  nutrientsPer100Schema,
  portionGrams,
  scaleNutrients,
  type Intensity,
  type IsoDate,
  type MealType,
  type Nutrients,
  type PortionUnit,
} from "@nutribalance/shared";
import type { ActivityType, DiaryEntry, Product } from "@/api/types";
import { hapticSuccess, hapticTap } from "@/lib/haptics";
import { hasNutrients, productTitle } from "@/lib/product";
import { store, syncActions } from "@/store";
import { notifyLocalChange } from "./events";
import * as repo from "./repo";
import { requestSync } from "./sync";

const now = () => new Date().toISOString();

/** После записи: счетчик очереди, обновление экранов, вибрация и синхронизация. */
async function afterWrite(date?: IsoDate, feedback: "success" | "tap" = "tap") {
  if (feedback === "success") hapticSuccess();
  else hapticTap();
  store.dispatch(syncActions.pendingChanged(await repo.pendingCount()));
  notifyLocalChange();
  void requestSync({ dates: date ? [date] : [] });
}

/** Добавить продукт в прием пищи (ФТ.03). КБЖУ порции считаются так же, как на сервере. */
export async function addProductEntry(p: {
  product: Product;
  date: IsoDate;
  mealType: MealType;
  quantity: number;
  unit: PortionUnit;
  per100Override?: Nutrients;
}) {
  const { product } = p;
  const override = p.per100Override && nutrientsPer100Schema.parse(p.per100Override);
  const per100 = override ?? (hasNutrients(product) ? product : null);
  if (!per100) throw new Error("У продукта нет данных о пищевой ценности");
  const grams = portionGrams(p.quantity, p.unit, product.pieceWeightG);
  const n = scaleNutrients(per100, grams);
  const entry: DiaryEntry = {
    id: Crypto.randomUUID(),
    date: p.date,
    mealType: p.mealType,
    productId: product.id,
    name: productTitle(product),
    quantity: p.quantity,
    unit: p.unit,
    grams,
    ...n,
    updatedAt: now(),
  };
  await repo.putEntry(entry);
  await repo.cacheProducts([product], { used: true });
  await repo.enqueue({
    method: "POST",
    path: "/diary/entries",
    recordId: entry.id,
    body: {
      id: entry.id,
      date: entry.date,
      mealType: entry.mealType,
      productId: product.id,
      quantity: entry.quantity,
      unit: entry.unit,
      per100Override: override,
      updatedAt: entry.updatedAt,
    },
  });
  await afterWrite(p.date, "success");
  return entry;
}

/** Быстрое добавление калорий без продукта (ФТ.02). */
export async function addQuickEntry(p: {
  date: IsoDate;
  mealType: MealType;
  name?: string;
  kcal: number;
  protein?: number;
  fat?: number;
  carbs?: number;
}) {
  const entry: DiaryEntry = {
    id: Crypto.randomUUID(),
    date: p.date,
    mealType: p.mealType,
    productId: null,
    name: p.name?.trim() || "Быстрое добавление",
    quantity: 1,
    unit: "pcs",
    grams: 0,
    kcal: p.kcal,
    protein: p.protein ?? 0,
    fat: p.fat ?? 0,
    carbs: p.carbs ?? 0,
    updatedAt: now(),
  };
  await repo.putEntry(entry);
  await repo.enqueue({
    method: "POST",
    path: "/diary/entries",
    recordId: entry.id,
    body: {
      id: entry.id,
      date: entry.date,
      mealType: entry.mealType,
      quick: { name: entry.name, kcal: entry.kcal, protein: entry.protein, fat: entry.fat, carbs: entry.carbs },
      updatedAt: entry.updatedAt,
    },
  });
  await afterWrite(p.date, "success");
}

/** Изменение порции: КБЖУ пересчитываются из снимка записи (как на сервере). */
export async function updateEntryPortion(
  entry: DiaryEntry,
  change: { quantity: number; unit: PortionUnit; mealType: MealType; pieceWeightG: number | null },
) {
  const isQuick = entry.grams === 0;
  let grams = 0;
  let ratio: number;
  if (isQuick) {
    ratio = change.quantity / entry.quantity;
  } else {
    grams = portionGrams(change.quantity, change.unit, change.pieceWeightG);
    ratio = grams / entry.grams;
  }
  const updated: DiaryEntry = {
    ...entry,
    mealType: change.mealType,
    quantity: change.quantity,
    unit: isQuick ? entry.unit : change.unit,
    grams,
    kcal: entry.kcal * ratio,
    protein: entry.protein * ratio,
    fat: entry.fat * ratio,
    carbs: entry.carbs * ratio,
    updatedAt: now(),
  };
  await repo.putEntry(updated);
  await repo.enqueue({
    method: "PATCH",
    path: `/diary/entries/${entry.id}`,
    recordId: entry.id,
    body: { quantity: change.quantity, unit: updated.unit, mealType: change.mealType, updatedAt: updated.updatedAt },
  });
  await afterWrite(entry.date);
}

export async function deleteEntry(entry: DiaryEntry) {
  await repo.markDeleted("entries", entry.id);
  await repo.enqueue({ method: "DELETE", path: `/diary/entries/${entry.id}`, recordId: entry.id });
  await afterWrite(entry.date);
}

/** Повторить прием пищи с другой даты (ФТ.02). */
export async function copyMeal(from: { date: IsoDate; meal: MealType }, to: { date: IsoDate; meal: MealType }) {
  const source = (await repo.entriesOn(from.date)).filter((e) => e.mealType === from.meal);
  for (const e of source) {
    const copy: DiaryEntry = { ...e, id: Crypto.randomUUID(), date: to.date, mealType: to.meal, updatedAt: now() };
    await repo.putEntry(copy);
    const body = copy.productId
      ? { productId: copy.productId, quantity: copy.quantity, unit: copy.unit, copyFromEntryId: e.id }
      : { quick: { name: copy.name, kcal: copy.kcal, protein: copy.protein, fat: copy.fat, carbs: copy.carbs } };
    await repo.enqueue({
      method: "POST",
      path: "/diary/entries",
      recordId: copy.id,
      body: { id: copy.id, date: copy.date, mealType: copy.mealType, updatedAt: copy.updatedAt, ...body },
    });
  }
  await afterWrite(to.date, "success");
  return source.length;
}

// --- Вода ---

export async function addWater(date: IsoDate, amountMl: number) {
  const entry = { id: Crypto.randomUUID(), date, amountMl, loggedAt: now() };
  await repo.putWater(entry);
  await repo.enqueue({ method: "POST", path: "/water", recordId: entry.id, body: entry });
  await afterWrite(date, "success");
}

export async function deleteWater(id: string, date: IsoDate) {
  await repo.markDeleted("water", id);
  await repo.enqueue({ method: "DELETE", path: `/water/${id}`, recordId: id });
  await afterWrite(date);
}

// --- Активность ---

export function metFor(type: ActivityType, intensity: Intensity): number {
  return type.met[intensity];
}

export async function addActivity(p: { date: IsoDate; type: ActivityType; intensity: Intensity; durationMin: number }) {
  const weightKg = (await repo.latestWeight(p.date)) ?? (await repo.latestWeight());
  if (weightKg == null) throw new Error("Сначала заполните анкету профиля");
  const activity = {
    id: Crypto.randomUUID(),
    date: p.date,
    activityTypeId: p.type.id,
    name: p.type.name,
    intensity: p.intensity,
    durationMin: p.durationMin,
    kcal: activityKcal(metFor(p.type, p.intensity), weightKg, p.durationMin),
    updatedAt: now(),
  };
  await repo.putActivity(activity);
  await repo.enqueue({
    method: "POST",
    path: "/activities",
    recordId: activity.id,
    body: {
      id: activity.id,
      date: activity.date,
      activityTypeId: activity.activityTypeId,
      intensity: activity.intensity,
      durationMin: activity.durationMin,
      updatedAt: activity.updatedAt,
    },
  });
  await afterWrite(p.date, "success");
}

export async function deleteActivity(id: string, date: IsoDate) {
  await repo.markDeleted("activities", id);
  await repo.enqueue({ method: "DELETE", path: `/activities/${id}`, recordId: id });
  await afterWrite(date);
}

// --- Вес ---

export async function addWeight(date: IsoDate, weightKg: number) {
  const entry = { id: Crypto.randomUUID(), date, weightKg };
  await repo.putWeight(entry);
  await repo.enqueue({ method: "POST", path: "/weight", recordId: entry.id, body: entry });
  await afterWrite(date, "success");
}

/** Удалить ошибочное взвешивание. Последнее оставшееся удалить нельзя — от него считается норма. */
export async function deleteWeight(id: string, date: IsoDate) {
  if ((await repo.weightEntries(2)).length < 2) throw new Error("Нельзя удалить единственное взвешивание");
  await repo.markDeleted("weights", id);
  await repo.enqueue({ method: "DELETE", path: `/weight/${id}`, recordId: id });
  await afterWrite(date);
}
