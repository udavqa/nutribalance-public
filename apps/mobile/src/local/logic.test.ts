import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/errors";
import type { Activity, DiaryEntry, Profile, WaterEntry } from "@/api/types";
import { dayLabel, grams, kcal, parseNumber, parseRuDate, plural, toRuDate } from "@/lib/format";
import { outboxDecision } from "./policy";
import { buildDay } from "./summary";

const TODAY = "2026-10-23";

const profile: Profile = {
  sex: "male",
  birthDate: "1996-01-15",
  heightCm: 180,
  weightKg: 80,
  targetWeightKg: 75,
  activityLevel: "moderate",
  goal: "lose",
  paceKgPerWeek: 0.5,
  kcalOverride: null,
  proteinOverride: null,
  fatOverride: null,
  carbsOverride: null,
  waterTargetMl: null,
  glassMl: 250,
  countActivity: true,
  bmi: 24.7,
  goalForecastDate: null,
};

const entry = (over: Partial<DiaryEntry>): DiaryEntry => ({
  id: Math.random().toString(),
  date: TODAY,
  mealType: "breakfast",
  productId: "p",
  name: "Сырники",
  quantity: 150,
  unit: "g",
  grams: 150,
  kcal: 375,
  protein: 15,
  fat: 30,
  carbs: 12,
  updatedAt: "",
  ...over,
});

describe("итоги дня на устройстве совпадают с сервером", () => {
  it("норма 2209 ккал, съедено 375, бег 352 ккал увеличивает лимит", () => {
    const activities: Activity[] = [
      { id: "a", date: TODAY, activityTypeId: "running", name: "Бег", intensity: "moderate", durationMin: 30, kcal: 352, updatedAt: "" },
    ];
    const water: WaterEntry[] = [{ id: "w", date: TODAY, amountMl: 250, loggedAt: "" }];
    const day = buildDay({
      date: TODAY,
      today: TODAY,
      profile,
      weightKg: 80,
      entries: [entry({}), entry({ mealType: "lunch", kcal: 500, protein: 40, fat: 10, carbs: 60 })],
      water,
      activities,
      loggedDates: ["2026-10-22", TODAY],
    });
    expect(day.norms.kcal).toBeCloseTo(2209, 6);
    expect(day.eaten.kcal).toBe(875);
    expect(day.targetKcal).toBeCloseTo(2561, 6);
    expect(day.remainingKcal).toBeCloseTo(1686, 6);
    expect(day.meals.breakfast.kcal).toBe(375);
    expect(day.meals.lunch.entries).toHaveLength(1);
    expect(day.waterMl).toBe(250);
    expect(day.waterTargetMl).toBe(2400);
    expect(day.status.kcal).toBe("ok");
    expect(day.status.protein).toBe("neutral");
    expect(day.streak).toBe(2);
    expect(day.activityCount).toBe(1);
  });

  it("новый вес пересчитывает норму без сервера", () => {
    const day = buildDay({ date: TODAY, today: TODAY, profile, weightKg: 78, entries: [], water: [], activities: [], loggedDates: [] });
    expect(day.norms.kcal).toBeCloseTo(2178, 6);
  });
});

describe("политика очереди синхронизации", () => {
  it("сеть, 5xx, 401 и 429 — повторить позже", () => {
    expect(outboxDecision(new ApiError(0, "network", ""))).toBe("retry");
    expect(outboxDecision(new ApiError(503, "x", ""))).toBe("retry");
    expect(outboxDecision(new ApiError(401, "x", ""))).toBe("retry");
    expect(outboxDecision(new ApiError(429, "x", ""))).toBe("retry");
    expect(outboxDecision(new Error("?"))).toBe("retry");
  });

  it("ошибки данных (400, 409, 422) — снять с очереди", () => {
    expect(outboxDecision(new ApiError(400, "validation_error", ""))).toBe("drop");
    expect(outboxDecision(new ApiError(409, "conflict", ""))).toBe("drop");
    expect(outboxDecision(new ApiError(422, "future_date", ""))).toBe("drop");
  });
});

describe("форматирование", () => {
  it("округление только при показе: ккал до целых, БЖУ до 0,1", () => {
    expect(kcal(99.99)).toBe("100");
    expect(grams(73.63)).toBe("73,6");
  });

  it("даты и числа", () => {
    expect(dayLabel(TODAY, TODAY)).toBe("Сегодня");
    expect(dayLabel("2026-10-22", TODAY)).toBe("Вчера");
    expect(dayLabel("2026-10-20", TODAY)).toBe("вт, 20 окт");
    expect(parseRuDate("5.1.1996")).toBe("1996-01-05");
    expect(toRuDate("1996-01-05")).toBe("05.01.1996");
    expect(parseNumber("72,5")).toBe(72.5);
    expect(parseNumber("")).toBeNull();
    expect([1, 2, 5, 11, 21].map((n) => plural(n, "день", "дня", "дней"))).toEqual(["день", "дня", "дней", "дней", "день"]);
  });
});
