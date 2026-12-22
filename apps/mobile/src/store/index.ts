// Состояние приложения (ТЗ, п. 4.3): Redux Toolkit + RTK Query.
import { configureStore, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";
import { api } from "@/api/endpoints";
import type { User } from "@/api/types";

// --- Авторизация ---

interface AuthState {
  status: "loading" | "signedOut" | "signedIn";
  user: User | null;
  /** Анкета заполнена — можно показывать дневник. */
  hasProfile: boolean;
}

const authSlice = createSlice({
  name: "auth",
  initialState: { status: "loading", user: null, hasProfile: false } as AuthState,
  reducers: {
    signedIn(state, action: PayloadAction<{ user: User | null; hasProfile: boolean }>) {
      state.status = "signedIn";
      state.user = action.payload.user;
      state.hasProfile = action.payload.hasProfile;
    },
    profileCompleted(state) {
      state.hasProfile = true;
    },
    signedOut(state) {
      state.status = "signedOut";
      state.user = null;
      state.hasProfile = false;
    },
  },
});

// --- Синхронизация ---

interface SyncState {
  online: boolean;
  syncing: boolean;
  pending: number;
  lastSyncAt: string | null;
  lastError: string | null;
}

const syncSlice = createSlice({
  name: "sync",
  initialState: { online: true, syncing: false, pending: 0, lastSyncAt: null, lastError: null } as SyncState,
  reducers: {
    connectivityChanged(state, action: PayloadAction<boolean>) {
      state.online = action.payload;
    },
    syncStarted(state) {
      state.syncing = true;
    },
    syncFinished(state, action: PayloadAction<{ pending: number; ok: boolean; error?: string | null }>) {
      state.syncing = false;
      state.pending = action.payload.pending;
      if (action.payload.ok) state.lastSyncAt = new Date().toISOString();
      if (action.payload.error !== undefined) state.lastError = action.payload.error;
    },
    pendingChanged(state, action: PayloadAction<number>) {
      state.pending = action.payload;
    },
  },
});

// --- Настройки ---

export type ThemeMode = "system" | "light" | "dark";

const settingsSlice = createSlice({
  name: "settings",
  initialState: { themeMode: "system" as ThemeMode },
  reducers: {
    themeModeChanged(state, action: PayloadAction<ThemeMode>) {
      state.themeMode = action.payload;
    },
  },
});

export const authActions = authSlice.actions;
export const syncActions = syncSlice.actions;
export const settingsActions = settingsSlice.actions;

export const store = configureStore({
  reducer: {
    auth: authSlice.reducer,
    sync: syncSlice.reducer,
    settings: settingsSlice.reducer,
    [api.reducerPath]: api.reducer,
  },
  middleware: (getDefault) => getDefault().concat(api.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
