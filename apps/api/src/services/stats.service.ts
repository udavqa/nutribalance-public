// Статистика (ФТ.07, ФТ.08): калории по дням, средние значения, стрик.
import { addDays, currentStreak, diffDays, type IsoDate } from "@nutribalance/shared";
import type { Deps } from "../deps.ts";
import { fromIsoDate, num, toIsoDate } from "../lib/convert.ts";
import { loggedDates } from "./diary.service.ts";
import { loadUserNorms, userToday } from "./profile.service.ts";
import { periodStart, type Period } from "./tracking.service.ts";

/** Максимум дней для периода «все время». */
const MAX_DAYS = 366;

interface DayTotals {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

async function dailyTotals(deps: Deps, userId: string, period: Period) {
  const today = await userToday(deps, userId);
  let start = periodStart(period, today);
  if (!start) {
    const first = await deps.db.diaryEntry.findFirst({
      where: { userId, deletedAt: null },
      orderBy: { date: "asc" },
      select: { date: true },
    });
    start = first ? toIsoDate(first.date) : today;
    if (diffDays(today, start) >= MAX_DAYS) start = addDays(today, -(MAX_DAYS - 1));
  }

  const rows = await deps.db.diaryEntry.groupBy({
    by: ["date"],
    where: { userId, deletedAt: null, date: { gte: fromIsoDate(start), lte: fromIsoDate(today) } },
    _sum: { kcal: true, protein: true, fat: true, carbs: true },
  });
  const byDate = new Map<IsoDate, DayTotals>(
    rows.map((r) => [
      toIsoDate(r.date),
      {
        kcal: num(r._sum.kcal) ?? 0,
        protein: num(r._sum.protein) ?? 0,
        fat: num(r._sum.fat) ?? 0,
        carbs: num(r._sum.carbs) ?? 0,
      },
    ]),
  );
  return { today, start, byDate };
}

export async function caloriesByDay(deps: Deps, userId: string, period: Period) {
  const { today, start, byDate } = await dailyTotals(deps, userId, period);
  const { norms } = await loadUserNorms(deps, userId, today);
  const days: { date: IsoDate; kcal: number }[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) days.push({ date: d, kcal: byDate.get(d)?.kcal ?? 0 });
  return { period, normKcal: norms.kcal, days };
}

export async function summary(deps: Deps, userId: string, period: Period) {
  const { today, byDate } = await dailyTotals(deps, userId, period);
  const days = [...byDate.values()];
  const avg = (key: keyof DayTotals) => (days.length ? days.reduce((s, d) => s + d[key], 0) / days.length : 0);
  return {
    period,
    daysLogged: days.length,
    average: { kcal: avg("kcal"), protein: avg("protein"), fat: avg("fat"), carbs: avg("carbs") },
    streak: currentStreak(await loggedDates(deps, userId), today),
  };
}
