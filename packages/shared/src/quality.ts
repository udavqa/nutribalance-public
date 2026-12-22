// Проверка качества КБЖУ (ТЗ, п. 4.6) и автоподтверждение продуктов (ФТ.04).
import { KCAL_PER_GRAM, type Nutrients } from "./nutrition";

export type DataQuality = "ok" | "suspicious";
export type QualityIssue = "negative" | "macros_over_100" | "kcal_over_900" | "kcal_mismatch";

export const KCAL_MISMATCH_SHARE = 0.2;

export function atwaterKcal(n: Omit<Nutrients, "kcal">): number {
  return n.protein * KCAL_PER_GRAM.protein + n.fat * KCAL_PER_GRAM.fat + n.carbs * KCAL_PER_GRAM.carbs;
}

export function assessNutrition(per100: Nutrients): { quality: DataQuality; issues: QualityIssue[] } {
  const issues: QualityIssue[] = [];
  if ([per100.kcal, per100.protein, per100.fat, per100.carbs].some((v) => v < 0)) issues.push("negative");
  if (per100.protein + per100.fat + per100.carbs > 100) issues.push("macros_over_100");
  if (per100.kcal > 900) issues.push("kcal_over_900");
  const expected = atwaterKcal(per100);
  // Допуск только на погрешность вычислений у границы 20 %.
  const epsilon = 4 * Number.EPSILON * Math.max(expected, per100.kcal);
  if (Math.abs(per100.kcal - expected) > expected * KCAL_MISMATCH_SHARE + epsilon) {
    issues.push("kcal_mismatch");
  }
  return { quality: issues.length ? "suspicious" : "ok", issues };
}

// --- Автоподтверждение ---

export const AUTO_APPROVE_MIN_USERS = 3;
export const AUTO_APPROVE_TOLERANCE = 0.1;
const KEYS = ["kcal", "protein", "fat", "carbs"] as const;

export interface Submission extends Nutrients {
  userId: string;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function medianOf(list: Nutrients[]): Nutrients {
  return {
    kcal: median(list.map((s) => s.kcal)),
    protein: median(list.map((s) => s.protein)),
    fat: median(list.map((s) => s.fat)),
    carbs: median(list.map((s) => s.carbs)),
  };
}

// Отсчёт от медианы без абсолютного минимума. При нуле допустим только ноль.
// Поправка на двоичную арифметику нужна для границы, например 1,1 − 1.
const tolerance = (center: number) => Math.abs(center) * (AUTO_APPROVE_TOLERANCE + 4 * Number.EPSILON);

/**
 * Значения для общей базы, если не менее 3 разных пользователей ввели совпадающие КБЖУ
 * (разброс по каждому показателю — не более 10 %); иначе null (нужна модерация).
 */
export function findConsensus(submissions: Submission[]): Nutrients | null {
  const latestByUser = new Map<string, Submission>();
  for (const s of submissions) latestByUser.set(s.userId, s);
  const all = [...latestByUser.values()];
  if (all.length < AUTO_APPROVE_MIN_USERS) return null;

  const center = medianOf(all);
  const agreeing = all.filter((s) => KEYS.every((k) => Math.abs(s[k] - center[k]) <= tolerance(center[k])));
  if (agreeing.length < AUTO_APPROVE_MIN_USERS) return null;

  const result = medianOf(agreeing);
  const spreadOk = KEYS.every((k) => {
    const values = agreeing.map((s) => s[k]);
    return Math.max(...values) - Math.min(...values) <= tolerance(result[k]);
  });
  return spreadOk ? result : null;
}
