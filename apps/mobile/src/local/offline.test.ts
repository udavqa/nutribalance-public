import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { addDays } from "@nutribalance/shared";
import { addActivity, addProductEntry, addWater } from "./actions";
import * as repo from "./repo";
import { flushOutbox, pauseSync, requestSync, resumeSync } from "./sync";

const request = vi.hoisted(() => vi.fn());
vi.mock("expo-sqlite", async () => (await import("../../test/sqlite")).createSqliteMock());
vi.mock("expo-crypto", () => import("node:crypto"));
vi.mock("@/lib/haptics", () => ({ hapticTap: vi.fn(), hapticSuccess: vi.fn() }));
vi.mock("@/api/client", async () => ({ ...(await import("@/api/errors")), apiRequest: request }));
vi.mock("@/api/endpoints", () => ({ api: { util: { invalidateTags: vi.fn() } } }));
vi.mock("@/store", () => ({
  store: { dispatch: vi.fn() },
  syncActions: { pendingChanged: vi.fn(), syncStarted: vi.fn(), syncFinished: vi.fn() },
}));

it("загружает 7 дней, сохраняет три вида записей без сети и отправляет их один раз", async () => {
  const date = "2026-10-23";
  const dates = Array.from({ length: 7 }, (_, i) => addDays(date, -i));
  request.mockImplementation(async (path: string) => {
    if (path === "/profile") return { today: date };
    if (path === "/weight?period=all") return { entries: [{ id: randomUUID(), date, weightKg: 80 }] };
    if (path.startsWith("/water?date=")) return { entries: [] };
    if (path.startsWith("/diary?date=")) return { entries: [{
      id: randomUUID(), date: path.split("=")[1], name: "Контроль", mealType: "lunch", quantity: 1,
      unit: "pcs", productId: null, grams: 0, kcal: 100, protein: 0, fat: 0, carbs: 0, updatedAt: new Date().toISOString(),
    }] };
    return { items: [] };
  });
  await requestSync({ full: true });
  expect(request.mock.calls.map(([url]) => url).filter((url) => url.startsWith("/diary?"))).toEqual(
    dates.map((day) => "/diary?date=" + day),
  );
  await pauseSync();
  request.mockClear();
  for (const day of dates) expect(await repo.entriesOn(day)).toHaveLength(1);
  await addProductEntry({ date, mealType: "breakfast", quantity: 150, unit: "g", product: {
    id: randomUUID(), name: "Продукт", brand: null, barcode: null, kcal: 250, protein: 10, fat: 10, carbs: 30,
    pieceWeightG: null, packageSize: null, source: "base", status: "approved", quality: "ok", rejectReason: null, isOwn: false,
  } });
  await addWater(date, 250);
  await addActivity({ date, type: { id: "running", name: "Бег", met: { light: 6, moderate: 9.8, high: 12 } },
    durationMin: 30, intensity: "moderate" });
  expect(request).not.toHaveBeenCalled();
  expect(await repo.entriesOn(date)).toContainEqual(expect.objectContaining({ kcal: 375 }));
  expect(await repo.waterOn(date)).toMatchObject([{ amountMl: 250 }]);
  expect(await repo.activitiesOn(date)).toMatchObject([{ kcal: 352 }]);
  const ids = (await repo.outboxItems()).map((item) => item.record_id);
  expect(new Set(ids).size).toBe(3);
  resumeSync();
  for (let i = 0; i < 2; i++) expect(await flushOutbox()).toEqual({ result: "done", dropped: [] });
  expect(request.mock.calls.map(([path]) => path)).toEqual(["/diary/entries", "/water", "/activities"]);
  expect(request.mock.calls.map(([, options]) => options.body.id)).toEqual(ids);
  expect(await repo.pendingCount()).toBe(0);
});
