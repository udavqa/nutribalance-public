// Вода (ФТ.05), физическая активность (ФТ.06) и вес (ФТ.07).
import { z } from "zod";
import {
  activityCreateSchema,
  activityKcal,
  addDays,
  waterCreateSchema,
  weightCreateSchema,
  type Intensity,
  type IsoDate,
} from "@nutribalance/shared";
import type { Deps } from "../deps.ts";
import type { Activity, ActivityType, WaterEntry, WeightEntry } from "../generated/prisma/client.ts";
import { fromIsoDate, num, toIsoDate } from "../lib/convert.ts";
import { conflict, notFound, unprocessable } from "../lib/http.ts";
import { assertNotFuture, userToday, weightOn } from "./profile.service.ts";

export type Period = "week" | "month" | "all";

/** Первая дата периода (включительно); null — за все время. */
export function periodStart(period: Period, today: IsoDate): IsoDate | null {
  if (period === "week") return addDays(today, -6);
  if (period === "month") return addDays(today, -29);
  return null;
}

/** Общая проверка для записей с UUID клиента: чужая запись — конфликт, удаленная — не воскрешаем. */
async function guardClientId<T extends { userId: string; deletedAt: Date | null }>(
  find: () => Promise<T | null>,
  userId: string,
): Promise<T | null> {
  const existing = await find();
  if (existing && existing.userId !== userId) throw conflict("Запись с таким идентификатором уже существует");
  return existing;
}

// --- Вода ---

const serializeWater = (w: WaterEntry) => ({
  id: w.id,
  date: toIsoDate(w.date),
  amountMl: w.amountMl,
  loggedAt: w.loggedAt.toISOString(),
});

export async function listWater(deps: Deps, userId: string, date: IsoDate) {
  const entries = await deps.db.waterEntry.findMany({
    where: { userId, date: fromIsoDate(date), deletedAt: null },
    orderBy: { loggedAt: "asc" },
  });
  return { date, totalMl: entries.reduce((s, e) => s + e.amountMl, 0), entries: entries.map(serializeWater) };
}

export async function addWater(deps: Deps, userId: string, input: z.output<typeof waterCreateSchema>) {
  assertNotFuture(input.date, await userToday(deps, userId));
  const existing = await guardClientId(() => deps.db.waterEntry.findUnique({ where: { id: input.id } }), userId);
  if (existing) return { entry: serializeWater(existing), created: false };
  const entry = await deps.db.waterEntry.create({
    data: {
      id: input.id,
      userId,
      date: fromIsoDate(input.date),
      amountMl: input.amountMl,
      loggedAt: input.loggedAt ? new Date(input.loggedAt) : deps.now(),
    },
  });
  return { entry: serializeWater(entry), created: true };
}

export async function deleteWater(deps: Deps, userId: string, id: string) {
  const entry = await deps.db.waterEntry.findUnique({ where: { id } });
  if (!entry || entry.userId !== userId) throw notFound("Запись не найдена");
  if (!entry.deletedAt) await deps.db.waterEntry.update({ where: { id }, data: { deletedAt: deps.now() } });
}

// --- Активность ---

const serializeActivityType = (t: ActivityType) => ({
  id: t.id,
  name: t.name,
  met: { light: num(t.metLight), moderate: num(t.metModerate), high: num(t.metHigh) },
});

export async function listActivityTypes(deps: Deps) {
  const types = await deps.db.activityType.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return types.map(serializeActivityType);
}

function metFor(t: ActivityType, intensity: Intensity): number {
  return num(intensity === "light" ? t.metLight : intensity === "moderate" ? t.metModerate : t.metHigh);
}

const serializeActivity = (a: Activity & { activityType: ActivityType }) => ({
  id: a.id,
  date: toIsoDate(a.date),
  activityTypeId: a.activityTypeId,
  name: a.activityType.name,
  intensity: a.intensity,
  durationMin: a.durationMin,
  kcal: num(a.kcal),
  updatedAt: a.updatedAt.toISOString(),
});

export async function listActivities(deps: Deps, userId: string, date: IsoDate) {
  const items = await deps.db.activity.findMany({
    where: { userId, date: fromIsoDate(date), deletedAt: null },
    include: { activityType: true },
    orderBy: { createdAt: "asc" },
  });
  return items.map(serializeActivity);
}

export async function addActivity(deps: Deps, userId: string, input: z.output<typeof activityCreateSchema>) {
  assertNotFuture(input.date, await userToday(deps, userId));
  const updatedAt = input.updatedAt ? new Date(input.updatedAt) : deps.now();
  const existing = await guardClientId(
    () => deps.db.activity.findUnique({ where: { id: input.id }, include: { activityType: true } }),
    userId,
  );
  if (existing && (existing.deletedAt || existing.updatedAt >= updatedAt)) {
    return { activity: serializeActivity(existing), created: false };
  }

  const type = await deps.db.activityType.findUnique({ where: { id: input.activityTypeId } });
  if (!type) throw unprocessable("Неизвестный вид активности", "unknown_activity_type");
  const weightKg = await weightOn(deps, userId, input.date);
  if (weightKg == null) throw conflict("Сначала заполните анкету профиля", "profile_required");

  const data = {
    date: fromIsoDate(input.date),
    activityTypeId: type.id,
    intensity: input.intensity,
    durationMin: input.durationMin,
    kcal: activityKcal(metFor(type, input.intensity), weightKg, input.durationMin),
    updatedAt,
  };
  const activity = existing
    ? await deps.db.activity.update({ where: { id: input.id }, data, include: { activityType: true } })
    : await deps.db.activity.create({ data: { ...data, id: input.id, userId }, include: { activityType: true } });
  return { activity: serializeActivity(activity), created: !existing };
}

export async function deleteActivity(deps: Deps, userId: string, id: string) {
  const activity = await deps.db.activity.findUnique({ where: { id } });
  if (!activity || activity.userId !== userId) throw notFound("Запись не найдена");
  if (!activity.deletedAt) await deps.db.activity.update({ where: { id }, data: { deletedAt: deps.now() } });
}

// --- Вес ---

const serializeWeight = (w: WeightEntry) => ({ id: w.id, date: toIsoDate(w.date), weightKg: num(w.weightKg) });

/** Записи веса за период: по одной (последней) на дату, по возрастанию даты. */
export async function listWeight(deps: Deps, userId: string, period: Period) {
  const today = await userToday(deps, userId);
  const start = periodStart(period, today);
  const entries = await deps.db.weightEntry.findMany({
    where: { userId, deletedAt: null, ...(start && { date: { gte: fromIsoDate(start) } }) },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
  const byDate = new Map<string, WeightEntry>();
  for (const e of entries) byDate.set(toIsoDate(e.date), e);
  return { period, entries: [...byDate.values()].map(serializeWeight) };
}

export async function addWeight(deps: Deps, userId: string, input: z.output<typeof weightCreateSchema>) {
  assertNotFuture(input.date, await userToday(deps, userId));
  const existing = await guardClientId(() => deps.db.weightEntry.findUnique({ where: { id: input.id } }), userId);
  if (existing) return { entry: serializeWeight(existing), created: false };
  const entry = await deps.db.weightEntry.create({
    data: { id: input.id, userId, date: fromIsoDate(input.date), weightKg: input.weightKg },
  });
  return { entry: serializeWeight(entry), created: true };
}

export async function deleteWeight(deps: Deps, userId: string, id: string) {
  const entry = await deps.db.weightEntry.findUnique({ where: { id } });
  if (!entry || entry.userId !== userId) throw notFound("Запись не найдена");
  const remaining = await deps.db.weightEntry.count({ where: { userId, deletedAt: null, id: { not: id } } });
  if (!remaining) throw conflict("Нельзя удалить единственное взвешивание", "last_weight_entry");
  if (!entry.deletedAt) await deps.db.weightEntry.update({ where: { id }, data: { deletedAt: deps.now() } });
}
