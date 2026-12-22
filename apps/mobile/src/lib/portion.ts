import { assessNutrition, nutrientsPer100Schema, type Nutrients } from "@nutribalance/shared";
import type { Product } from "@/api/types";
import { parseNumber } from "./format";

export type NutritionDraft = Record<keyof Nutrients, string>;

export function nutritionDraft(product: Product): NutritionDraft {
  const field = (value: number | null) => value == null ? "" : String(value).replace(".", ",");
  return {
    kcal: field(product.kcal),
    protein: field(product.protein),
    fat: field(product.fat),
    carbs: field(product.carbs),
  };
}

function decimal(value: string) {
  return /^\d*(?:[.,]\d*)?$/.test(value.trim()) ? parseNumber(value) : null;
}

/** Невалидная правка не должна незаметно подменяться исходными значениями. */
export function reviewNutrition(product: Product, draft: NutritionDraft | null) {
  const errors: Partial<NutritionDraft> = {};
  const original = nutrientsPer100Schema.safeParse(product).data ?? null;
  const flagged = product.quality === "suspicious" || !original || assessNutrition(original).quality === "suspicious";
  if (!draft) {
    return { flagged, errors, per100: original, needsConfirmation: flagged && !!original };
  }
  const parsed = nutrientsPer100Schema.safeParse({
    kcal: decimal(draft.kcal),
    protein: decimal(draft.protein),
    fat: decimal(draft.fat),
    carbs: decimal(draft.carbs),
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof Nutrients;
      errors[field] ??= issue.code === "custom" ? issue.message
        : field === "kcal" ? "Введите число от 0 до 900" : "Введите число от 0 до 100";
    }
    return { flagged, errors, per100: null, needsConfirmation: false };
  }
  const needsConfirmation = assessNutrition(parsed.data).quality === "suspicious";
  return { flagged, errors, per100: parsed.data, needsConfirmation };
}
