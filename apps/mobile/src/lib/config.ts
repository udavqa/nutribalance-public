import Constants from "expo-constants";

/**
 * Адрес API. По умолчанию — компьютер, на котором запущен Expo (тот же IP, порт 3000),
 * чтобы приложение в Expo Go на телефоне видело локальный сервер.
 */
function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return `http://${host ?? "localhost"}:3000/api/v1`;
}

export const API_URL = resolveApiUrl();
