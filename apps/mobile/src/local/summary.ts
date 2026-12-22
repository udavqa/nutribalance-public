// Итоги дня на устройстве — те же формулы, что на сервере, поэтому экран работает без сети.
import {
  computeNorms,
  currentStreak,
  progressStatus,
  summarizeDay,
  type IsoDate,
  type Norms,
  type NutrientKind,
  type ProgressStatus,
} from "@nutribalance/shared";
import type { Activity, DiaryEntry, Profile, WaterEntry } from "@/api/types";

export interface LocalDay {
  date: IsoDate;
  norms: Norms;
  eaten: { kcal: number; protein: number; fat: number; carbs: number };
  burnedKcal: number;
  targetKcal: number;
  remainingKcal: number;
  waterMl: number;
  waterTargetMl: number;
  glassMl: number;
  activityCount: number;
  status: Record<NutrientKind, ProgressStatus>;
  meals: Record<DiaryEntry["mealType"], { entries: DiaryEntry[]; kcal: number }>;
  streak: number;
}

export function normsFor(profile: Profile, weightKg: number, today: IsoDate): Norms {
  return computeNorms(
    {
      sex: profile.sex,
      birthDate: profile.birthDate,
      heightCm: profile.heightCm,
      weightKg,
      activityLevel: profile.activityLevel,
      goal: profile.goal,
      paceKgPerWeek: profile.paceKgPerWeek,
      kcalOverride: profile.kcalOverride,
      proteinOverride: profile.proteinOverride,
      fatOverride: profile.fatOverride,
      carbsOverride: profile.carbsOverride,
      waterOverrideMl: profile.waterTargetMl,
    },
    today,
  );
}

export function buildDay(p: {
  date: IsoDate;
  today: IsoDate;
  profile: Profile;
  weightKg: number;
  entries: DiaryEntry[];
  water: WaterEntry[];
  activities: Activity[];
  loggedDates: IsoDate[];
}): LocalDay {
  const norms = normsFor(p.profile, p.weightKg, p.today);
  const s = summarizeDay({
    entries: p.entries,
    activityKcal: p.activities.map((a) => a.kcal),
    waterMl: p.water.map((w) => w.amountMl),
    normKcal: norms.kcal,
    countActivity: p.profile.countActivity,
  });
  const goal = p.profile.goal;
  const meals = {
    breakfast: { entries: [] as DiaryEntry[], kcal: 0 },
    lunch: { entries: [] as DiaryEntry[], kcal: 0 },
    dinner: { entries: [] as DiaryEntry[], kcal: 0 },
    snack: { entries: [] as DiaryEntry[], kcal: 0 },
  };
  for (const e of p.entries) {
    meals[e.mealType].entries.push(e);
    meals[e.mealType].kcal += e.kcal;
  }
  return {
    date: p.date,
    norms,
    eaten: s.eaten,
    burnedKcal: s.burnedKcal,
    targetKcal: s.targetKcal,
    remainingKcal: s.remainingKcal,
    waterMl: s.waterMl,
    waterTargetMl: norms.waterMl,
    glassMl: p.profile.glassMl,
    activityCount: p.activities.length,
    status: {
      kcal: progressStatus("kcal", s.eaten.kcal, s.targetKcal, goal),
      protein: progressStatus("protein", s.eaten.protein, norms.protein, goal),
      fat: progressStatus("fat", s.eaten.fat, norms.fat, goal),
      carbs: progressStatus("carbs", s.eaten.carbs, norms.carbs, goal),
    },
    meals,
    streak: currentStreak(p.loggedDates, p.today),
  };
}
