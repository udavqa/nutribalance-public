import type { Product } from "@/api/types";
import { grams, kcal } from "./format";

export const SOURCE_LABEL: Record<Product["source"], string> = {
  base: "Проверено",
  off: "Open Food Facts",
  user: "Пользователь",
};

export const STATUS_LABEL: Record<Product["status"], string> = {
  private: "Личный",
  pending: "На модерации",
  approved: "В общей базе",
  rejected: "Отклонен",
};

export function productTitle(p: Product): string {
  return p.brand ? `${p.name} (${p.brand})` : p.name;
}

/** «250 ккал · Б 10 Ж 20 У 8 · Open Food Facts · на 100 г». */
export function productSubtitle(p: Product): string {
  const parts = [
    p.kcal != null ? `${kcal(p.kcal)} ккал` : "нет данных о КБЖУ",
    p.protein != null ? `Б ${grams(p.protein)} Ж ${grams(p.fat ?? 0)} У ${grams(p.carbs ?? 0)}` : null,
    p.status === "approved" ? SOURCE_LABEL[p.source] : "Мой продукт",
  ];
  return `${parts.filter(Boolean).join(" · ")} · на 100 г`;
}

export function hasNutrients(
  p: Product,
): p is Product & { kcal: number; protein: number; fat: number; carbs: number } {
  return p.kcal != null && p.protein != null && p.fat != null && p.carbs != null;
}
