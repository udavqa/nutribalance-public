import { describe, expect, it } from "vitest";
import {
  activityKcal,
  bmi,
  computeNorms,
  currentStreak,
  forecastGoalDate,
  portionGrams,
  progressStatus,
  roundKcal,
  roundMacro,
  scaleNutrients,
  sumNutrients,
  summarizeDay,
} from "./nutrition";
import { addDays, ageOn, dateInTimeZone, isIsoDate } from "./dates";

const TODAY = "2026-10-23";

describe("тест-кейс «Регистрация и расчет нормы» (ТЗ, 6.1)", () => {
  const norms = computeNorms(
    {
      sex: "male",
      birthDate: "1996-01-15", // 30 лет на TODAY
      heightCm: 180,
      weightKg: 80,
      activityLevel: "moderate",
      goal: "lose",
      paceKgPerWeek: 0.5,
    },
    TODAY,
  );

  it("BMR = 1780, TDEE = 2759, норма = 2209 ккал", () => {
    expect(norms.bmr).toBeCloseTo(1780, 6);
    expect(norms.tdee).toBeCloseTo(2759, 6);
    expect(norms.kcal).toBeCloseTo(2209, 6);
    expect(norms.raisedToMinimum).toBe(false);
  });

  it("БЖУ 160 / 73,6 / 226,6 г, вода 2400 мл", () => {
    expect(norms.protein).toBeCloseTo(160, 6);
    expect(roundMacro(norms.fat)).toBe(73.6);
    expect(roundMacro(norms.carbs)).toBe(226.6);
    expect(norms.waterMl).toBe(2400);
  });
});

describe("тест-кейс «Минимальная норма»", () => {
  it("поднимает норму до 1200 ккал и сообщает об этом", () => {
    const norms = computeNorms(
      {
        sex: "female",
        birthDate: "1981-05-01", // 45 лет
        heightCm: 155,
        weightKg: 50,
        activityLevel: "minimal",
        goal: "lose",
        paceKgPerWeek: 0.75,
      },
      TODAY,
    );
    expect(norms.kcal).toBe(1200);
    expect(norms.raisedToMinimum).toBe(true);
  });

  it("дефицит не превышает 25 % TDEE", () => {
    const norms = computeNorms(
      {
        sex: "male",
        birthDate: "1996-01-15",
        heightCm: 180,
        weightKg: 90,
        activityLevel: "minimal",
        goal: "lose",
        paceKgPerWeek: 0.75,
      },
      TODAY,
    );
    expect(norms.kcal).toBeCloseTo(norms.tdee * 0.75, 6);
  });
});

describe("ручная норма", () => {
  it("заменяет калории, а БЖУ пересчитываются от нее", () => {
    const norms = computeNorms(
      {
        sex: "male",
        birthDate: "1996-01-15",
        heightCm: 180,
        weightKg: 80,
        activityLevel: "moderate",
        goal: "maintain",
        paceKgPerWeek: 0.5,
        kcalOverride: 2500,
        proteinOverride: 150,
      },
      TODAY,
    );
    expect(norms.kcal).toBe(2500);
    expect(norms.protein).toBe(150);
    expect(norms.fat).toBeCloseTo(750 / 9, 6);
    expect(norms.isManual).toBe(true);
  });
});

describe("порции", () => {
  it("тест-кейс «Добавление продукта через поиск»: 250 ккал/100 г × 150 г = 375 ккал", () => {
    const portion = scaleNutrients({ kcal: 250, protein: 10, fat: 20, carbs: 8 }, 150);
    expect(portion.kcal).toBeCloseTo(375, 6);
    expect(portion.protein).toBeCloseTo(15, 6);
    expect(portion.fat).toBeCloseTo(30, 6);
    expect(portion.carbs).toBeCloseTo(12, 6);
  });

  it("тест-кейс «Порция в штуках»: 2 шт. × 55 г = 110 г", () => {
    expect(portionGrams(2, "pcs", 55)).toBe(110);
    expect(portionGrams(200, "ml")).toBe(200);
    expect(() => portionGrams(1, "pcs", null)).toThrow();
  });

  it("при показе 59,5 ккал и 1,05 г не округляет вниз из-за двоичной погрешности", () => {
    const portion = scaleNutrients({ kcal: 170, protein: 3, fat: 10, carbs: 17 }, 35);
    expect(roundKcal(portion.kcal)).toBe(60);
    expect(roundMacro(portion.protein)).toBe(1.1);
    expect(roundKcal(59.499999)).toBe(59);
    expect(roundMacro(1.049999)).toBe(1);
  });

  it("тест-кейс «Округление»: 3 × 33,33 г продукта 100 ккал/100 г = 100 ккал", () => {
    const portions = [1, 2, 3].map(() => scaleNutrients({ kcal: 100, protein: 0, fat: 0, carbs: 0 }, 33.33));
    expect(portions.map((p) => roundKcal(p.kcal))).toEqual([33, 33, 33]);
    expect(roundKcal(sumNutrients(portions).kcal)).toBe(100);
  });
});

describe("активность", () => {
  it("тест-кейс «Добавление активности»: бег MET 9,8, 80 кг, 30 мин = 352 ккал", () => {
    expect(activityKcal(9.8, 80, 30)).toBeCloseTo(352, 6);
  });

  it("лимит дня растет только при включенной настройке", () => {
    const base = { entries: [], activityKcal: [352], waterMl: [], normKcal: 2209 };
    expect(summarizeDay({ ...base, countActivity: true }).targetKcal).toBeCloseTo(2561, 6);
    expect(summarizeDay({ ...base, countActivity: false }).targetKcal).toBe(2209);
  });
});

describe("цветовая индикация", () => {
  it("калории при похудении: зеленый < 90 %, желтый 90–100 %, красный > 100 %", () => {
    expect(progressStatus("kcal", 1500, 2000, "lose")).toBe("ok");
    expect(progressStatus("kcal", 1900, 2000, "lose")).toBe("warning");
    expect(progressStatus("kcal", 2000, 2000, "lose")).toBe("warning");
    expect(progressStatus("kcal", 2100, 2000, "lose")).toBe("over");
  });

  it("жиры при 43 % нормы — зеленые", () => {
    expect(progressStatus("fat", 30, 70, "maintain")).toBe("ok");
  });

  it("белки: недобор нейтральный, от 90 % — зеленый, превышение не ошибка", () => {
    expect(progressStatus("protein", 45, 120, "lose")).toBe("neutral");
    expect(progressStatus("protein", 110, 120, "lose")).toBe("ok");
    expect(progressStatus("protein", 200, 120, "lose")).toBe("ok");
  });

  it("калории при наборе массы: 90–110 % зеленый, больше — желтый", () => {
    expect(progressStatus("kcal", 1000, 3000, "gain")).toBe("neutral");
    expect(progressStatus("kcal", 3000, 3000, "gain")).toBe("ok");
    expect(progressStatus("kcal", 3500, 3000, "gain")).toBe("warning");
  });
});

describe("прочее", () => {
  it("ИМТ", () => {
    expect(bmi(80, 180)).toBeCloseTo(24.69, 2);
  });

  it("прогноз даты цели: 5 кг при 0,5 кг/нед = 70 дней", () => {
    expect(forecastGoalDate({ currentKg: 80, targetKg: 75, goal: "lose", paceKgPerWeek: 0.5, today: TODAY })).toBe(
      addDays(TODAY, 70),
    );
    expect(forecastGoalDate({ currentKg: 70, targetKg: 75, goal: "lose", paceKgPerWeek: 0.5, today: TODAY })).toBeNull();
  });

  it("стрик считается со вчера, если сегодня записей нет", () => {
    const days = ["2026-10-20", "2026-10-21", "2026-10-22"];
    expect(currentStreak(days, TODAY)).toBe(3);
    expect(currentStreak([...days, TODAY], TODAY)).toBe(4);
    expect(currentStreak(["2026-10-20"], TODAY)).toBe(0);
  });

  it("даты", () => {
    expect(ageOn("1996-10-24", TODAY)).toBe(29);
    expect(ageOn("1996-10-23", TODAY)).toBe(30);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(dateInTimeZone(new Date("2026-10-22T22:30:00Z"), "Europe/Moscow")).toBe("2026-10-23");
  });
});

it("углеводы: границы 90 и 100 процентов относятся к предупреждению", () => {
  expect([89, 90, 100, 101].map((v) => progressStatus("carbs", v, 100, "maintain")))
    .toEqual(["ok", "warning", "warning", "over"]);
});
