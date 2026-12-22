import { randomUUID } from "node:crypto";
import {
  bmi,
  computeNorms,
  dateInTimeZone,
  forecastGoalDate,
  isValidTimeZone,
  type IsoDate,
  type Norms,
  type ProfileInput,
} from "@nutribalance/shared";
import type { Deps } from "../deps.ts";
import { fromIsoDate, num, toIsoDate } from "../lib/convert.ts";
import { conflict, notFound, unprocessable } from "../lib/http.ts";

/** Сегодняшняя дата в часовом поясе пользователя. */
export async function userToday(deps: Deps, userId: string): Promise<IsoDate> {
  const user = await deps.db.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  if (!user) throw notFound("Пользователь не найден");
  return dateInTimeZone(deps.now(), user.timezone);
}

/** Запрет записей в будущие даты (ФТ.02). */
export function assertNotFuture(date: IsoDate, today: IsoDate) {
  if (date > today) throw unprocessable("Нельзя добавлять записи в будущие даты", "future_date");
}

/** Вес на дату: последнее взвешивание не позже этой даты, иначе самое раннее. */
export async function weightOn(deps: Deps, userId: string, date?: IsoDate): Promise<number | null> {
  const where = { userId, deletedAt: null };
  const latest = await deps.db.weightEntry.findFirst({
    where: date ? { ...where, date: { lte: fromIsoDate(date) } } : where,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  if (latest) return num(latest.weightKg);
  if (!date) return null;
  const earliest = await deps.db.weightEntry.findFirst({ where, orderBy: [{ date: "asc" }, { createdAt: "asc" }] });
  return earliest ? num(earliest.weightKg) : null;
}

export interface UserNorms {
  norms: Norms;
  weightKg: number;
  goal: "lose" | "maintain" | "gain";
  countActivity: boolean;
  glassMl: number;
}

/** Нормы пользователя на сегодня; 409, если анкета не заполнена. */
export async function loadUserNorms(deps: Deps, userId: string, today: IsoDate): Promise<UserNorms> {
  const profile = await deps.db.profile.findUnique({ where: { userId } });
  const weightKg = await weightOn(deps, userId);
  if (!profile || weightKg == null) throw conflict("Сначала заполните анкету профиля", "profile_required");

  const norms = computeNorms(
    {
      sex: profile.sex,
      birthDate: toIsoDate(profile.birthDate),
      heightCm: num(profile.heightCm),
      weightKg,
      activityLevel: profile.activityLevel,
      goal: profile.goal,
      paceKgPerWeek: num(profile.paceKgPerWeek),
      kcalOverride: profile.kcalOverride,
      proteinOverride: num(profile.proteinOverride),
      fatOverride: num(profile.fatOverride),
      carbsOverride: num(profile.carbsOverride),
      waterOverrideMl: profile.waterTargetMl,
    },
    today,
  );
  return {
    norms,
    weightKg,
    goal: profile.goal,
    countActivity: profile.countActivity,
    glassMl: profile.glassMl,
  };
}

export async function getProfile(deps: Deps, userId: string) {
  const user = await deps.db.user.findUnique({ where: { id: userId }, include: { profile: true } });
  if (!user) throw notFound("Пользователь не найден");
  const today = dateInTimeZone(deps.now(), user.timezone);
  const base = {
    user: { id: user.id, email: user.email, role: user.role, timezone: user.timezone },
    today,
  };
  const p = user.profile;
  const weightKg = await weightOn(deps, userId);
  if (!p || weightKg == null) return { ...base, profile: null, norms: null };

  const { norms } = await loadUserNorms(deps, userId, today);
  const heightCm = num(p.heightCm);
  const targetWeightKg = num(p.targetWeightKg);
  const paceKgPerWeek = num(p.paceKgPerWeek);
  return {
    ...base,
    profile: {
      sex: p.sex,
      birthDate: toIsoDate(p.birthDate),
      heightCm,
      weightKg,
      targetWeightKg,
      activityLevel: p.activityLevel,
      goal: p.goal,
      paceKgPerWeek,
      kcalOverride: p.kcalOverride,
      proteinOverride: num(p.proteinOverride),
      fatOverride: num(p.fatOverride),
      carbsOverride: num(p.carbsOverride),
      waterTargetMl: p.waterTargetMl,
      glassMl: p.glassMl,
      countActivity: p.countActivity,
      bmi: bmi(weightKg, heightCm),
      goalForecastDate: forecastGoalDate({ currentKg: weightKg, targetKg: targetWeightKg, goal: p.goal, paceKgPerWeek, today }),
    },
    norms,
  };
}

export async function saveProfile(deps: Deps, userId: string, input: ProfileInput) {
  const user = await deps.db.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound("Пользователь не найден");
  const timezone = input.timezone && isValidTimeZone(input.timezone) ? input.timezone : user.timezone;
  const today = dateInTimeZone(deps.now(), timezone);

  const data = {
    sex: input.sex,
    birthDate: fromIsoDate(input.birthDate),
    heightCm: input.heightCm,
    targetWeightKg: input.targetWeightKg,
    activityLevel: input.activityLevel,
    goal: input.goal,
    paceKgPerWeek: input.paceKgPerWeek,
    kcalOverride: input.kcalOverride ?? null,
    proteinOverride: input.proteinOverride ?? null,
    fatOverride: input.fatOverride ?? null,
    carbsOverride: input.carbsOverride ?? null,
    waterTargetMl: input.waterTargetMl ?? null,
    ...(input.glassMl !== undefined && { glassMl: input.glassMl }),
    ...(input.countActivity !== undefined && { countActivity: input.countActivity }),
  };
  const currentWeight = await weightOn(deps, userId);

  await deps.db.$transaction([
    deps.db.user.update({ where: { id: userId }, data: { timezone } }),
    deps.db.profile.upsert({ where: { userId }, create: { userId, ...data }, update: data }),
    // Новый текущий вес становится записью взвешивания на сегодня (ФТ.07)
    ...(currentWeight !== input.weightKg
      ? [
          deps.db.weightEntry.create({
            data: { id: randomUUID(), userId, date: fromIsoDate(today), weightKg: input.weightKg },
          }),
        ]
      : []),
  ]);
  return getProfile(deps, userId);
}

/** Удаление аккаунта и всех данных (ФТ.01). Подтвержденные продукты остаются в общей базе без автора. */
export async function deleteAccount(deps: Deps, userId: string) {
  await deps.db.$transaction([
    deps.db.product.deleteMany({ where: { createdById: userId, status: { not: "approved" } } }),
    deps.db.user.delete({ where: { id: userId } }),
  ]);
}
