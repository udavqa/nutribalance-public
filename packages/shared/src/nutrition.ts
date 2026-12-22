// Правила расчетов из раздела 2 ТЗ («Правила расчетов»).
import { addDays, ageOn, type IsoDate } from "./dates";

export type Sex = "male" | "female";
export type Goal = "lose" | "maintain" | "gain";
export type ActivityLevel = "minimal" | "light" | "moderate" | "high" | "very_high";
export type NutrientKind = "kcal" | "protein" | "fat" | "carbs";

export interface Nutrients {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

export const ZERO_NUTRIENTS: Nutrients = { kcal: 0, protein: 0, fat: 0, carbs: 0 };

export const KCAL_PER_GRAM = { protein: 4, fat: 9, carbs: 4 } as const;
/** Энергия 1 кг массы тела, ккал. */
export const KCAL_PER_KG_BODY = 7700;

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  minimal: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  very_high: 1.9,
};

export const PACE_OPTIONS = [0.25, 0.5, 0.75] as const;
export type Pace = (typeof PACE_OPTIONS)[number];

/** Дефицит не может превышать эту долю TDEE. */
export const MAX_DEFICIT_SHARE = 0.25;
export const MIN_CALORIES: Record<Sex, number> = { female: 1200, male: 1500 };

/** Белки, г на 1 кг веса. */
export const PROTEIN_PER_KG: Record<Goal, number> = { lose: 2.0, maintain: 1.6, gain: 1.6 };
export const FAT_SHARE = 0.3;
export const MIN_FAT_PER_KG = 0.8;
export const WATER_ML_PER_KG = 30;
export const DEFAULT_WATER_ML = 2000;

/** Базовый обмен по формуле Миффлина — Сан Жеора. */
export function bmr(p: { sex: Sex; weightKg: number; heightCm: number; age: number }): number {
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === "male" ? 5 : -161);
}

export function tdee(bmrKcal: number, level: ActivityLevel): number {
  return bmrKcal * ACTIVITY_FACTORS[level];
}

/** Суточный дефицит/профицит для темпа изменения веса. */
export function dailyEnergyDelta(paceKgPerWeek: number): number {
  return (paceKgPerWeek * KCAL_PER_KG_BODY) / 7;
}

export function calorieTarget(p: {
  tdee: number;
  goal: Goal;
  paceKgPerWeek: number;
  sex: Sex;
}): { kcal: number; raisedToMinimum: boolean } {
  const delta = dailyEnergyDelta(p.paceKgPerWeek);
  let kcal = p.tdee;
  if (p.goal === "lose") kcal = p.tdee - Math.min(delta, p.tdee * MAX_DEFICIT_SHARE);
  else if (p.goal === "gain") kcal = p.tdee + delta;

  const min = MIN_CALORIES[p.sex];
  return kcal < min ? { kcal: min, raisedToMinimum: true } : { kcal, raisedToMinimum: false };
}

export function macroTargets(p: { kcal: number; weightKg: number; goal: Goal }) {
  const protein = p.weightKg * PROTEIN_PER_KG[p.goal];
  const fatKcal = Math.max(p.kcal * FAT_SHARE, MIN_FAT_PER_KG * p.weightKg * KCAL_PER_GRAM.fat);
  const fat = fatKcal / KCAL_PER_GRAM.fat;
  const carbs = Math.max(0, (p.kcal - protein * KCAL_PER_GRAM.protein - fatKcal) / KCAL_PER_GRAM.carbs);
  return { protein, fat, carbs };
}

/** Норма воды, округленная до 50 мл. */
export function waterTarget(weightKg: number | null | undefined): number {
  if (!weightKg) return DEFAULT_WATER_ML;
  return Math.round((WATER_ML_PER_KG * weightKg) / 50) * 50;
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

export interface NormsInput {
  sex: Sex;
  birthDate: IsoDate;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  paceKgPerWeek: number;
  /** Ручная норма из профиля (ФТ.01). */
  kcalOverride?: number | null;
  proteinOverride?: number | null;
  fatOverride?: number | null;
  carbsOverride?: number | null;
  waterOverrideMl?: number | null;
}

export interface Norms {
  bmr: number;
  tdee: number;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  waterMl: number;
  raisedToMinimum: boolean;
  isManual: boolean;
}

export function computeNorms(input: NormsInput, today: IsoDate): Norms {
  const age = ageOn(input.birthDate, today);
  const bmrKcal = bmr({ sex: input.sex, weightKg: input.weightKg, heightCm: input.heightCm, age });
  const tdeeKcal = tdee(bmrKcal, input.activityLevel);
  const target = calorieTarget({
    tdee: tdeeKcal,
    goal: input.goal,
    paceKgPerWeek: input.paceKgPerWeek,
    sex: input.sex,
  });

  const kcal = input.kcalOverride ?? target.kcal;
  const macros = macroTargets({ kcal, weightKg: input.weightKg, goal: input.goal });
  const isManual =
    input.kcalOverride != null ||
    input.proteinOverride != null ||
    input.fatOverride != null ||
    input.carbsOverride != null;

  return {
    bmr: bmrKcal,
    tdee: tdeeKcal,
    kcal,
    protein: input.proteinOverride ?? macros.protein,
    fat: input.fatOverride ?? macros.fat,
    carbs: input.carbsOverride ?? macros.carbs,
    waterMl: input.waterOverrideMl ?? waterTarget(input.weightKg),
    raisedToMinimum: input.kcalOverride == null && target.raisedToMinimum,
    isManual,
  };
}

/** Прогноз даты достижения целевого веса; null, если цель не задана или направление не совпадает. */
export function forecastGoalDate(p: {
  currentKg: number;
  targetKg: number;
  goal: Goal;
  paceKgPerWeek: number;
  today: IsoDate;
}): IsoDate | null {
  if (p.goal === "maintain" || p.paceKgPerWeek <= 0) return null;
  const diff = p.goal === "lose" ? p.currentKg - p.targetKg : p.targetKg - p.currentKg;
  if (diff <= 0) return null;
  return addDays(p.today, Math.ceil((diff / p.paceKgPerWeek) * 7));
}

// --- Порции ---

export type PortionUnit = "g" | "ml" | "pcs";

/** Вес порции в граммах; для жидкостей 1 мл = 1 г. */
export function portionGrams(quantity: number, unit: PortionUnit, pieceWeightG?: number | null): number {
  if (unit === "pcs") {
    if (!pieceWeightG) throw new Error("Для продукта не задан вес одной штуки");
    return quantity * pieceWeightG;
  }
  return quantity;
}

export function scaleNutrients(per100: Nutrients, grams: number): Nutrients {
  const k = grams / 100;
  return {
    kcal: per100.kcal * k,
    protein: per100.protein * k,
    fat: per100.fat * k,
    carbs: per100.carbs * k,
  };
}

export function sumNutrients(list: Iterable<Nutrients>): Nutrients {
  const total = { ...ZERO_NUTRIENTS };
  for (const n of list) {
    total.kcal += n.kcal;
    total.protein += n.protein;
    total.fat += n.fat;
    total.carbs += n.carbs;
  }
  return total;
}

// --- Округление: только при отображении ---

// Например, 170 × 0,35 может дать 59,49999999999999 вместо 59,5.
function roundForDisplay(value: number): number {
  const half = Math.floor(value) + 0.5;
  const nearHalf = Math.abs(value - half) <= 4 * Number.EPSILON * Math.abs(value);
  return Math.round(nearHalf ? half : value);
}

export const roundKcal = (v: number): number => roundForDisplay(v);
export const roundMacro = (v: number): number => roundForDisplay(v * 10) / 10;

// --- Активность ---

/** Затраты без энергии покоя, уже учтенной в TDEE: (MET − 1) × вес × мин / 60. */
export function activityKcal(met: number, weightKg: number, minutes: number): number {
  return (Math.max(0, met - 1) * weightKg * minutes) / 60;
}

// --- Цветовая индикация ---

export type ProgressStatus = "neutral" | "ok" | "warning" | "over";

export function progressStatus(kind: NutrientKind, consumed: number, target: number, goal: Goal): ProgressStatus {
  if (target <= 0) return "neutral";
  const ratio = consumed / target;
  if (kind === "protein") return ratio >= 0.9 ? "ok" : "neutral";
  if (kind === "kcal" && goal === "gain") {
    if (ratio < 0.9) return "neutral";
    return ratio <= 1.1 ? "ok" : "warning";
  }
  if (ratio < 0.9) return "ok";
  return ratio <= 1 ? "warning" : "over";
}

// --- Итоги дня ---

export interface DaySummary {
  eaten: Nutrients;
  burnedKcal: number;
  /** Норма калорий с учетом тренировок (если включена настройка). */
  targetKcal: number;
  remainingKcal: number;
  waterMl: number;
}

export function summarizeDay(p: {
  entries: Iterable<Nutrients>;
  activityKcal: Iterable<number>;
  waterMl: Iterable<number>;
  normKcal: number;
  countActivity: boolean;
}): DaySummary {
  const eaten = sumNutrients(p.entries);
  let burnedKcal = 0;
  for (const k of p.activityKcal) burnedKcal += k;
  let waterMl = 0;
  for (const w of p.waterMl) waterMl += w;
  const targetKcal = p.normKcal + (p.countActivity ? burnedKcal : 0);
  return { eaten, burnedKcal, targetKcal, remainingKcal: targetKcal - eaten.kcal, waterMl };
}

/** Серия дней подряд с записями; если сегодня еще нет записей, серия считается со вчера. */
export function currentStreak(loggedDates: Iterable<IsoDate>, today: IsoDate): number {
  const set = new Set(loggedDates);
  let day = set.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (set.has(day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}
