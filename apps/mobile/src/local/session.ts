// Вход, выход и запуск приложения.
import NetInfo from "@react-native-community/netinfo";
import type { LoginInput, RegisterInput } from "@nutribalance/shared";
import {
  apiRequest,
  clearSession,
  hasStoredSession,
  refreshSession,
  saveSession,
  setSessionExpiredHandler,
  storedRefreshToken,
} from "@/api/client";
import { api } from "@/api/endpoints";
import type { AuthResponse, ProfileResponse } from "@/api/types";
import { resetTimings, startRestore } from "@/lib/timings";
import { cancelReminders } from "@/lib/notifications";
import { authActions, store, syncActions } from "@/store";
import { clearLocalData } from "./db";
import { notifyLocalChange } from "./events";
import * as repo from "./repo";
import { pauseSync, requestSync, resumeSync } from "./sync";

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
// Бесплатный экземпляр Render засыпает при простое и может запускаться до 50 секунд.
// Для входа и регистрации даём серверу проснуться; обычные запросы остаются короткими.
const AUTH_TIMEOUT_MS = 75_000;

async function afterAuth(auth: AuthResponse) {
  await pauseSync();
  // Если предыдущий процесс прервался при выходе, отделяем его данные до смены токена.
  if (await repo.getKv("profile")) await clearLocalData();
  await saveSession(auth);
  const profile = await apiRequest<ProfileResponse>("/profile");
  if (profile.user.id !== auth.user.id) throw new Error("Не удалось подтвердить владельца профиля");
  await clearLocalData({ restore: profile });
  resumeSync();
  store.dispatch(syncActions.pendingChanged(await repo.pendingCount()));
  store.dispatch(authActions.signedIn({ user: auth.user, hasProfile: Boolean(profile.profile) }));
  if (profile.profile) void requestSync({ full: true });
}

export async function login(input: LoginInput) {
  await afterAuth(
    await apiRequest<AuthResponse>("/auth/login", {
      method: "POST",
      body: input,
      auth: false,
      timeoutMs: AUTH_TIMEOUT_MS,
    }),
  );
}

export async function register(input: Omit<RegisterInput, "timezone">) {
  await afterAuth(
    await apiRequest<AuthResponse>("/auth/register", {
      method: "POST",
      body: { ...input, timezone: deviceTimeZone() },
      auth: false,
      timeoutMs: AUTH_TIMEOUT_MS,
    }),
  );
}

/** Анкета сохранена на сервере. */
export async function profileSaved(profile: ProfileResponse) {
  await repo.setKv("profile", profile);
  store.dispatch(authActions.profileCompleted());
  notifyLocalChange();
  void requestSync({ full: true });
}

async function resetLocal(deleteFor?: string) {
  resetTimings();
  await pauseSync();
  await clearLocalData({ deleteFor });
  await cancelReminders().catch(() => undefined);
  store.dispatch(api.util.resetApiState());
  store.dispatch(syncActions.pendingChanged(0));
  store.dispatch(authActions.signedOut());
  notifyLocalChange();
}

export async function logout() {
  if (await repo.pendingCount()) {
    await requestSync();
    if (await repo.pendingCount()) {
      throw new Error("Выход отменён. Изменения сохранены на устройстве. Дождитесь синхронизации и повторите выход.");
    }
    const error = store.getState().sync.lastError;
    if (error) throw new Error(`Выход отменён. ${error}`);
  }
  await pauseSync();
  try {
    const refreshToken = await storedRefreshToken();
    if (refreshToken) await apiRequest("/auth/logout", { method: "POST", body: { refreshToken }, auth: false });
  } catch {
    // Без сети токен истечет сам
  }
  try {
    await clearSession();
    await resetLocal();
  } catch (e) {
    resumeSync();
    throw e;
  }
}

export async function deleteAccount() {
  const userId = store.getState().auth.user?.id;
  if (!userId) throw new Error("Войдите в аккаунт заново");
  await apiRequest("/profile", { method: "DELETE" });
  await clearSession();
  await resetLocal(userId);
}

/** Запуск: восстановление сессии (в том числе без сети — по сохраненному профилю). */
export async function bootstrap() {
  const started = performance.now();
  resumeSync();
  setSessionExpiredHandler(() => {
    // Обновление токена может выполняться внутри самой синхронизации.
    // Не ждём завершения очереди из запроса, который она сейчас отправляет.
    void resetLocal().catch(() => store.dispatch(authActions.signedOut()));
  });

  NetInfo.addEventListener((state) => {
    const online = Boolean(state.isConnected && state.isInternetReachable !== false);
    const wasOnline = store.getState().sync.online;
    store.dispatch(syncActions.connectivityChanged(online));
    if (online && !wasOnline && store.getState().auth.status === "signedIn") void requestSync({ full: true });
  });

  if (!(await hasStoredSession())) {
    store.dispatch(authActions.signedOut());
    return;
  }
  const cached = await repo.getKv<ProfileResponse>("profile");
  if (cached?.profile) startRestore(started);
  await refreshSession();
  if (!(await hasStoredSession())) return;
  let profile: ProfileResponse;
  try {
    profile = await apiRequest<ProfileResponse>("/profile");
  } catch {
    if (!(await hasStoredSession())) return; // сессия истекла — уже вышли
    // Нет сети: работаем по сохраненным данным
    store.dispatch(authActions.signedIn({ user: cached?.user ?? null, hasProfile: Boolean(cached?.profile) }));
    store.dispatch(syncActions.pendingChanged(await repo.pendingCount()));
    if (cached?.profile) void requestSync();
    return;
  }
  if (cached?.user.id === profile.user.id) await repo.setKv("profile", profile);
  else await clearLocalData({ restore: profile });
  store.dispatch(syncActions.pendingChanged(await repo.pendingCount()));
  store.dispatch(authActions.signedIn({ user: profile.user, hasProfile: Boolean(profile.profile) }));
  if (profile.profile) void requestSync({ full: true });
}
