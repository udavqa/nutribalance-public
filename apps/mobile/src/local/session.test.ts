/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/errors";
import { clearSession, storedRefreshToken } from "@/api/client";
import { authActions, store } from "@/store";
import { getDb } from "./db";
import * as repo from "./repo";
import { bootstrap, deleteAccount, login, logout } from "./session";
import { requestSync } from "./sync";

vi.mock("expo-sqlite", async () => (await import("../../test/sqlite")).createSqliteMock());

const mocks = vi.hoisted(() => ({ request: vi.fn(), onExpired: vi.fn(), stored: vi.fn() }));
vi.mock("@/api/client", async () => ({
  ...(await import("@/api/errors")),
  apiRequest: mocks.request,
  clearSession: vi.fn(),
  saveSession: vi.fn(),
  hasStoredSession: mocks.stored,
  refreshSession: async () => false,
  storedRefreshToken: vi.fn(async () => "refresh"),
  setSessionExpiredHandler: mocks.onExpired,
}));
vi.mock("@react-native-community/netinfo", () => ({ default: { addEventListener: vi.fn() } }));
vi.mock("@/lib/notifications", () => ({ cancelReminders: async () => {} }));

const user = { id: "alice", email: "alice@example.org", role: "user" as const, timezone: "Europe/Moscow" };
const water = { id: "water-1", date: "2026-10-23", amountMl: 250, loggedAt: "2026-10-23T12:00:00Z" };

async function queueWater() {
  await repo.putWater(water);
  await repo.enqueue({ method: "POST", path: "/water", recordId: water.id, body: water });
}

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.request.mockReset();
  mocks.stored.mockResolvedValue(false);
  await bootstrap();
  await repo.setKv("profile", { user });
  store.dispatch(authActions.signedIn({ user, hasProfile: true }));
});

afterEach(async () => {
  const db = await getDb();
  await db.execAsync("DELETE FROM outbox; DELETE FROM water; DELETE FROM kv;");
  store.dispatch(authActions.signedOut());
});

describe("сохранность записей при выходе", () => {
  it.each([0, 503, 429])("при ошибке %i оставляет запись и сессию до успешного повтора", async (status) => {
    await queueWater();
    mocks.request.mockRejectedValue(new ApiError(status, "unavailable", "Сервер недоступен"));
    await expect(logout()).rejects.toThrow(/синхрониз/i);
    expect(await repo.waterOn(water.date)).toEqual([water]);
    expect(await repo.pendingCount()).toBe(1);
    expect(store.getState().auth.status).toBe("signedIn");
    expect(storedRefreshToken).not.toHaveBeenCalled();
    expect(clearSession).not.toHaveBeenCalled();

    mocks.request.mockResolvedValue(undefined);
    await logout();
    expect(mocks.request.mock.calls.map(([path]) => path)).toEqual(["/water", "/water", "/auth/logout"]);
    expect(mocks.request).toHaveBeenNthCalledWith(2, "/water", { method: "POST", body: water });
    expect(await repo.pendingCount()).toBe(0);
    expect(await repo.waterOn(water.date)).toEqual([]);
    expect(store.getState().auth.status).toBe("signedOut");
  });

  it("разрешает выход без сети, если все записи уже отправлены", async () => {
    await repo.putWater(water);
    mocks.request.mockRejectedValue(new ApiError(0, "offline", "Нет сети"));
    await logout();
    expect(clearSession).toHaveBeenCalledOnce();
    expect(await repo.waterOn(water.date)).toEqual([]);
    expect(store.getState().auth.status).toBe("signedOut");
  });

  it("при запуске без сети сохраняет очередь, а после подключения отправляет запись ровно один раз", async () => {
    await repo.setKv("profile", { user, profile: { weightKg: 80 } });
    await queueWater();
    mocks.stored.mockResolvedValue(true);
    mocks.request.mockRejectedValue(new ApiError(0, "offline", "Нет сети"));
    await bootstrap();
    await requestSync();
    expect(store.getState().auth.user?.id).toBe(user.id);
    expect(await repo.waterOn(water.date)).toEqual([water]);
    expect(await repo.pendingCount()).toBe(1);
    mocks.request.mockReset().mockResolvedValue(undefined);
    await Promise.all([requestSync(), requestSync()]);
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith("/water", { method: "POST", body: water });
    expect(await repo.pendingCount()).toBe(0);
    await logout();
  });

  it("при истечении сессии во время отправки приостанавливает повторы и сохраняет владельца", async () => {
    await queueWater();
    mocks.request.mockImplementationOnce(async () => {
      mocks.onExpired.mock.lastCall![0]();
      throw new ApiError(401, "unauthorized", "Сессия истекла");
    });
    await requestSync();
    await vi.waitFor(() => expect(store.getState().auth.status).toBe("signedOut"));
    await requestSync();
    expect(mocks.request).toHaveBeenCalledOnce();
    expect(await repo.outboxItems()).toEqual([]);
    const db = await getDb();
    expect(await db.getFirstAsync("SELECT paused_for FROM outbox")).toMatchObject({ paused_for: user.id });
  });

  it("после истечения сессии восстанавливает очередь только для её владельца", async () => {
    await queueWater();
    await mocks.onExpired.mock.lastCall![0]();
    await vi.waitFor(() => expect(store.getState().auth.status).toBe("signedOut"));
    expect(await repo.pendingCount()).toBe(0);
    expect(await repo.waterOn(water.date)).toEqual([]);

    for (const id of ["bob", user.id]) {
      const account = { ...user, id, email: id + "@example.org" };
      mocks.request.mockResolvedValueOnce({ user: account }).mockResolvedValueOnce({ user: account, profile: null });
      await login({ email: account.email, password: "example-password" });
      if (id === "bob") {
        expect(await repo.pendingCount()).toBe(0);
        await requestSync();
        expect(await repo.outboxItems()).toEqual([]);
        await deleteAccount();
      }
    }
    expect(await repo.pendingCount()).toBe(1);
    await requestSync();
    expect(mocks.request).toHaveBeenLastCalledWith("/water", { method: "POST", body: water });
    expect(await repo.pendingCount()).toBe(0);
  });

  it("явное удаление аккаунта удаляет и его неотправленные записи", async () => {
    await queueWater();
    await deleteAccount();
    expect(await repo.pendingCount()).toBe(0);
    const db = await getDb();
    expect(await db.getAllAsync("SELECT * FROM outbox")).toHaveLength(0);
    expect(await repo.waterOn(water.date)).toEqual([]);
    expect(mocks.request).toHaveBeenCalledWith("/profile", { method: "DELETE" });
  });
});
