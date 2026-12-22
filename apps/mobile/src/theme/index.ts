import { useColorScheme } from "react-native";
import { useAppSelector } from "@/store";
import { palettes, type Palette } from "./tokens";

export * from "./tokens";

/** Активная схема: настройка пользователя или системная тема. */
export function useScheme(): "light" | "dark" {
  const mode = useAppSelector((s) => s.settings.themeMode);
  const system = useColorScheme();
  if (mode === "light" || mode === "dark") return mode;
  return system === "dark" ? "dark" : "light";
}

export function usePalette(): Palette {
  return palettes[useScheme()];
}
