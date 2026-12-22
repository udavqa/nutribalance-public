import { useEffect, useState } from "react";
import { toIsoDate, type IsoDate } from "@nutribalance/shared";
import type { ActivityType, ProfileResponse } from "@/api/types";
import { useLocalVersion } from "./events";
import * as repo from "./repo";
import { buildDay, type LocalDay } from "./summary";

/** Асинхронный запрос к локальной базе; перезапускается при изменении данных. */
export function useLocalQuery<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; loading: boolean } {
  const version = useLocalVersion();
  const [state, setState] = useState<{ data: T | undefined; loading: boolean }>({ data: undefined, loading: true });
  useEffect(() => {
    let cancelled = false;
    fn().then(
      (data) => !cancelled && setState({ data, loading: false }),
      () => !cancelled && setState((s) => ({ ...s, loading: false })),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);
  return state;
}

export function useToday(): IsoDate {
  const [today, setToday] = useState(() => toIsoDate(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setToday(toIsoDate(new Date())), 60_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}

export function useCachedProfile() {
  return useLocalQuery(() => repo.getKv<ProfileResponse>("profile"), []);
}

export function useActivityTypes() {
  return useLocalQuery(async () => (await repo.getKv<ActivityType[]>("activityTypes")) ?? [], []);
}

/** Итоги дня из локальной базы (работает без сети). */
export function useDay(date: IsoDate): { day: LocalDay | null; loading: boolean } {
  const today = useToday();
  const { data, loading } = useLocalQuery(async () => {
    const profile = await repo.getKv<ProfileResponse>("profile");
    if (!profile?.profile) return null;
    const [entries, water, activities, weight, logged] = await Promise.all([
      repo.entriesOn(date),
      repo.waterOn(date),
      repo.activitiesOn(date),
      repo.latestWeight(),
      repo.loggedDates(),
    ]);
    return buildDay({
      date,
      today,
      profile: profile.profile,
      weightKg: weight ?? profile.profile.weightKg,
      entries,
      water,
      activities,
      loggedDates: logged,
    });
  }, [date, today]);
  return { day: data ?? null, loading };
}
