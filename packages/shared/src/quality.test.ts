import { describe, expect, it } from "vitest";
import { assessNutrition, findConsensus } from "./quality";
import { profileSchema, productCreateSchema } from "./schemas";

describe("тест-кейс «Качество данных»", () => {
  it("правдоподобные данные — ok", () => {
    expect(assessNutrition({ kcal: 52, protein: 3.2, fat: 2.5, carbs: 4.7 }).quality).toBe("ok"); // молоко 2,5 %
    expect(assessNutrition({ kcal: 15, protein: 0.8, fat: 0.1, carbs: 3 }).quality).toBe("ok"); // огурец
  });

  it("калорийность расходится с расчетной более чем на 20 % — под вопросом", () => {
    const r = assessNutrition({ kcal: 500, protein: 10, fat: 5, carbs: 50 }); // расчет 285
    expect(r.quality).toBe("suspicious");
    expect(r.issues).toContain("kcal_mismatch");
  });

  it("ровно 20 % допустимо, больше — предупреждение даже при разнице менее 10 ккал", () => {
    const macros = { protein: 5, fat: 0, carbs: 0 };
    for (const kcal of [16, 24]) expect(assessNutrition({ ...macros, kcal }).quality).toBe("ok");
    for (const kcal of [15.99, 24.01]) expect(assessNutrition({ ...macros, kcal }).issues).toContain("kcal_mismatch");
  });

  it("сумма БЖУ больше 100 г", () => {
    expect(assessNutrition({ kcal: 500, protein: 60, fat: 30, carbs: 20 }).issues).toContain("macros_over_100");
  });
});

describe("тест-кейс «Автоподтверждение»", () => {
  const base = { kcal: 250, protein: 10, fat: 12, carbs: 25 };

  it.each([
    ["fat", 1, 1.4], ["protein", 0, 0.01], ["carbs", 0.1, 0.12], ["kcal", 10, 11.01],
  ] as const)("отклоняет слишком большой разброс для %s при малых значениях", (key, value, other) => {
    const votes = [value, value, other].map((v, i) => ({ ...base, userId: String(i), [key]: v }));
    expect(findConsensus(votes)).toBeNull();
  });

  it("допускает ровно 10 % от медианы и три совпадающих нуля", () => {
    for (const fat of [[1, 1, 1.1], [0.19, 0.2, 0.21], [0, 0, 0]]) {
      const votes = fat.map((v, i) => ({ ...base, userId: String(i), fat: v }));
      expect(findConsensus(votes)?.fat).toBe(fat[1]);
    }
  });

  it("проверяет полный разброс, даже если крайние значения близки к медиане", () => {
    const votes = [0.94, 1, 1.06].map((fat, i) => ({ ...base, userId: String(i), fat }));
    expect(findConsensus(votes)).toBeNull();
  });

  it("три пользователя с КБЖУ в пределах 10 % — продукт подтверждается медианой", () => {
    const result = findConsensus([
      { userId: "a", ...base },
      { userId: "b", ...base, kcal: 255, fat: 12.5 },
      { userId: "c", ...base, kcal: 248 },
    ]);
    expect(result).toEqual({ kcal: 250, protein: 10, fat: 12, carbs: 25 });
  });

  it("расхождение больше 10 % — на модерацию", () => {
    expect(
      findConsensus([
        { userId: "a", ...base },
        { userId: "b", ...base, kcal: 320 },
        { userId: "c", ...base, kcal: 180 },
      ]),
    ).toBeNull();
  });

  it("повторные вводы одного пользователя считаются один раз", () => {
    expect(
      findConsensus([
        { userId: "a", ...base },
        { userId: "a", ...base },
        { userId: "b", ...base },
      ]),
    ).toBeNull();
  });

  it("выброс не мешает, если остальные трое совпадают", () => {
    const result = findConsensus([
      { userId: "a", ...base },
      { userId: "b", ...base },
      { userId: "c", ...base, kcal: 252 },
      { userId: "d", ...base, kcal: 600 },
    ]);
    expect(result?.kcal).toBe(250);
  });
});

describe("схемы проверки данных", () => {
  it("продукт: пустое название и сумма БЖУ > 100 отклоняются", () => {
    expect(productCreateSchema.safeParse({ name: " ", kcal: 100, protein: 1, fat: 1, carbs: 1 }).success).toBe(false);
    expect(productCreateSchema.safeParse({ name: "X", kcal: 100, protein: 60, fat: 30, carbs: 20 }).success).toBe(false);
    expect(productCreateSchema.safeParse({ name: "X", kcal: 100, protein: 6, fat: 3, carbs: 12 }).success).toBe(true);
  });

  it("профиль: возраст младше 16 лет отклоняется", () => {
    const year = new Date().getFullYear();
    const profile = {
      sex: "female",
      birthDate: `${year - 10}-01-01`,
      heightCm: 150,
      weightKg: 40,
      targetWeightKg: 40,
      activityLevel: "light",
      goal: "maintain",
      paceKgPerWeek: 0.5,
    };
    const r = profileSchema.safeParse(profile);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe("Введите корректный возраст (от 16 лет)");
    expect(profileSchema.safeParse({ ...profile, birthDate: `${year - 30}-01-01` }).success).toBe(true);
  });
});
