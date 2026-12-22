import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { diaryEntryCreateSchema } from "@nutribalance/shared";
import type { Product } from "@/api/types";
import { nutritionDraft, reviewNutrition } from "@/lib/portion";
import { addProductEntry, copyMeal, updateEntryPortion } from "./actions";
import * as repo from "./repo";

vi.mock("expo-sqlite", async () => (await import("../../test/sqlite")).createSqliteMock());
vi.mock("expo-crypto", () => import("node:crypto"));
vi.mock("@/lib/haptics", () => ({ hapticTap: vi.fn(), hapticSuccess: vi.fn() }));
vi.mock("@/store", () => ({ store: { dispatch: vi.fn() }, syncActions: { pendingChanged: vi.fn() } }));
vi.mock("./sync", () => ({ requestSync: vi.fn() }));

const product: Product = {
  id: randomUUID(), name: "Тестовый продукт", brand: null, barcode: null,
  kcal: 500, protein: 10, fat: 5, carbs: 20, pieceWeightG: 25, packageSize: null,
  source: "off", status: "approved", quality: "suspicious", rejectReason: null, isOwn: false,
};
const corrected = { kcal: "168", protein: "10,5", fat: "6.0", carbs: "18" };
const values = { kcal: 168, protein: 10.5, fat: 6, carbs: 18 };

describe("ФТ.03 — проверка КБЖУ перед добавлением", () => {
  it("предлагает подтвердить исходные данные, пересчитывает предупреждение и позволяет отменить правку", () => {
    expect(reviewNutrition({ ...product, quality: "ok" }, null).needsConfirmation).toBe(true);
    expect(reviewNutrition({ ...product, ...values }, null).needsConfirmation).toBe(true);
    expect(reviewNutrition({ ...product, ...values, quality: "ok" }, null).flagged).toBe(false);
    expect(reviewNutrition(product, nutritionDraft(product)).needsConfirmation).toBe(true);
    expect(reviewNutrition(product, corrected)).toMatchObject({ per100: values, needsConfirmation: false });
    expect(reviewNutrition(product, null).per100?.kcal).toBe(500);
  });

  it("отличает отсутствующее значение от нуля", () => {
    const partial = { ...product, kcal: 120, fat: null };
    expect(nutritionDraft(partial).fat).toBe("");
    expect(reviewNutrition(partial, null).per100).toBeNull();
    expect(reviewNutrition(partial, { ...nutritionDraft(partial), fat: "0" }).per100?.fat).toBe(0);
  });

  it.each([
    ["kcal", ""], ["kcal", "901"], ["protein", "-1"], ["fat", "101"],
    ["carbs", "90"], ["carbs", "1,2.3"], ["fat", "0x10"],
  ] as const)("блокирует ошибку %s = «%s» без подстановки каталога", (field, value) => {
    const result = reviewNutrition(product, { ...corrected, [field]: value });
    expect(result.per100).toBeNull();
    expect(result.errors[field]).toBeTruthy();
  });

  it("сохраняет правку в SQLite, изменяет порцию и ставит её копию в очередь без правки каталога", async () => {
    const date = "2026-10-23";
    const per100Override = reviewNutrition(product, corrected).per100!;
    const entry = await addProductEntry({ product, date, mealType: "breakfast", unit: "pcs", quantity: 2, per100Override });
    expect(await repo.getEntry(entry.id)).toMatchObject({ grams: 50, kcal: 84, protein: 5.25, fat: 3, carbs: 9 });
    await updateEntryPortion(entry, { unit: "g", quantity: 100, mealType: "breakfast", pieceWeightG: 25 });
    await copyMeal({ date, meal: "breakfast" }, { date, meal: "lunch" });
    const entries = await repo.entriesOn(date);
    expect(entries).toHaveLength(2);
    for (const e of entries) expect(e).toMatchObject({ ...values, grams: 100, unit: "g" });
    expect(await repo.cachedProduct(product.id)).toEqual(product);

    await addProductEntry({ product, date, mealType: "dinner", unit: "ml", quantity: 100 });
    expect((await repo.entriesOn(date)).find((e) => e.mealType === "dinner")?.kcal).toBe(500);
    const queue = await repo.outboxItems();
    expect(queue.map((item) => item.method)).toEqual(["POST", "PATCH", "POST", "POST"]);
    const posts = queue.filter((item) => item.method === "POST").map((item) => diaryEntryCreateSchema.parse(JSON.parse(item.body!)));
    expect(posts[0].per100Override).toEqual(values);
    expect(posts[1].copyFromEntryId).toBe(entry.id);
    expect(posts[2].per100Override).toBeUndefined();
  });
});
