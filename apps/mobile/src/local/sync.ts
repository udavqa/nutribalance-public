// Синхронизация (ТЗ, п. 4.7): очередь отправляется по порядку; запись удаляется из очереди только
// после ответа сервера; при сетевых ошибках — повтор позже. Затем данные дней обновляются с сервера.
import { addDays, type IsoDate } from "@nutribalance/shared";
import { ApiError, apiRequest } from "@/api/client";
import { api } from "@/api/endpoints";
import type { Activity, ActivityType, DiaryEntry, Product, ProfileResponse, WaterEntry, WeightEntry } from "@/api/types";
import { store, syncActions } from "@/store";
import { notifyLocalChange } from "./events";
import { outboxDecision } from "./policy";
import * as repo from "./repo";

export const CACHE_DAYS = 7;
const RETRY_BASE_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;

export type FlushResult = "done" | "offline";

export async function flushOutbox(): Promise<{ result: FlushResult; dropped: string[] }> {
  const dropped: string[] = [];
  for (const item of await repo.outboxItems()) {
    if (paused) return { result: "offline", dropped };
    try {
      await apiRequest(item.path, { method: item.method, body: item.body ? JSON.parse(item.body) : undefined });
      await repo.removeOutboxItem(item.seq);
    } catch (e) {
      if (item.method === "DELETE" && e instanceof ApiError && e.status === 404) {
        await repo.removeOutboxItem(item.seq);
        continue;
      }
      if (outboxDecision(e) === "retry") {
        await repo.bumpOutboxAttempt(item.seq);
        return { result: "offline", dropped };
      }
      dropped.push(e instanceof Error ? e.message : String(e));
      await repo.removeOutboxItem(item.seq);
    }
  }
  return { result: "done", dropped };
}

export async function pullDay(date: IsoDate) {
  const [diary, water, activities] = await Promise.all([
    apiRequest<{ entries: DiaryEntry[] }>(`/diary?date=${date}`),
    apiRequest<{ entries: WaterEntry[] }>(`/water?date=${date}`),
    apiRequest<{ items: Activity[] }>(`/activities?date=${date}`),
  ]);
  await repo.replaceDay(date, { entries: diary.entries, water: water.entries, activities: activities.items });
}

/** Профиль, справочники, вес и избранное — для работы без сети. */
async function pullReference() {
  const profile = await apiRequest<ProfileResponse>("/profile");
  await repo.setKv("profile", profile);
  const [types, weights, favorites, recent] = await Promise.all([
    apiRequest<{ items: ActivityType[] }>("/activity-types"),
    apiRequest<{ entries: WeightEntry[] }>("/weight?period=all"),
    apiRequest<{ items: Product[] }>("/favorites"),
    apiRequest<{ items: Product[] }>("/products/recent"),
  ]);
  await repo.setKv("activityTypes", types.items);
  await repo.replaceWeights(weights.entries);
  await repo.cacheProducts(recent.items, { used: true });
  await repo.cacheProducts(favorites.items, { favorite: true });
  await repo.setFavoriteLocal(favorites.items.map((p) => p.id));
  return profile;
}

let running: Promise<void> | null = null;
let requested: { full: boolean; dates: Set<IsoDate> } | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryDelay = RETRY_BASE_MS;
let paused = false;

/** До смены аккаунта завершаем текущий запрос и отменяем повторы старой сессии. */
export async function pauseSync() {
  paused = true;
  requested = null;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  retryDelay = RETRY_BASE_MS;
  await running;
}

export function resumeSync() {
  paused = false;
}

/**
 * Запустить синхронизацию. full — профиль, справочники и последние 7 дней;
 * иначе — только очередь и указанные даты.
 */
export function requestSync(opts: { full?: boolean; dates?: IsoDate[] } = {}): Promise<void> {
  if (paused) return Promise.resolve();
  requested ??= { full: false, dates: new Set() };
  requested.full ||= Boolean(opts.full);
  for (const d of opts.dates ?? []) requested.dates.add(d);
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

async function run() {
  while (requested) {
    const job = requested;
    requested = null;
    store.dispatch(syncActions.syncStarted());
    let ok = false;
    let error: string | null = null;
    try {
      const hadPending = (await repo.pendingCount()) > 0;
      const { result, dropped } = await flushOutbox();
      if (dropped.length) error = `Не удалось сохранить на сервере: ${dropped[0]}`;
      // Отправленные изменения влияют на статистику и график веса
      if (result === "done" && hadPending) store.dispatch(api.util.invalidateTags(["Stats", "Weight", "Profile"]));
      if (result === "done" && !paused) {
        if (job.full) {
          const profile = await pullReference();
          const today = profile.today;
          for (let i = 0; i < CACHE_DAYS; i++) job.dates.add(addDays(today, -i));
        }
        for (const date of job.dates) {
          if (paused) break;
          await pullDay(date);
        }
        ok = true;
        retryDelay = RETRY_BASE_MS;
      }
    } catch (e) {
      if (!(e instanceof ApiError && e.isNetwork)) error = e instanceof Error ? e.message : String(e);
    }
    store.dispatch(syncActions.syncFinished({ pending: await repo.pendingCount(), ok, error }));
    notifyLocalChange();
    if (!ok && !paused) scheduleRetry();
  }
}

function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void requestSync();
  }, retryDelay);
  retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS);
}
