// Дизайн-токены (ТЗ, раздел 3): светлая тема — основная, темная — по системе или вручную.
// Акцент — насыщенный зеленый; текст на акцентных кнопках темный: контраст выше, чем у белого на зеленом.
import type { ProgressStatus } from "@nutribalance/shared";
import type { ViewStyle } from "react-native";

export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textSecondary: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  link: string;
  warningText: string;
  danger: string;
  warning: string;
  water: string;
  neutralBar: string;
  track: string;
  /** Тень карточек; в темной теме дополнительно светлая рамка, иначе карточка сливается с фоном. */
  elevation: ViewStyle;
  /** Тень акцентных кнопок. */
  glow: ViewStyle;
  /** Собственные цвета белков, жиров и углеводов. */
  macro: { protein: string; fat: string; carbs: string };
  /** Фон и рамка карточек (мягкий зеленый оттенок) и начало градиента кольца. */
  card: string;
  cardBorder: string;
  ringStart: string;
}

export const palettes: Record<"light" | "dark", Palette> = {
  light: {
    background: "#F2F5F1",
    surface: "#FFFFFF",
    surfaceAlt: "#E6ECE5",
    border: "#D3DBD2",
    text: "#0C120C",
    textSecondary: "#4B564B",
    accent: "#2DBE54",
    accentText: "#04250D",
    accentSoft: "#DDF6E3",
    link: "#126332",
    warningText: "#814800",
    danger: "#B42330",
    warning: "#F29E0C",
    water: "#0EA5E9",
    neutralBar: "#8A968A",
    track: "#E3E9E2",
    elevation: {
      shadowColor: "#0B2A12",
      shadowOpacity: 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 4,
    },
    glow: {
      shadowColor: "#2DBE54",
      shadowOpacity: 0.27,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 5 },
      elevation: 4,
    },
    macro: { protein: "#2F7CF6", fat: "#E8459B", carbs: "#8B5CF6" },
    card: "#E3F7E8",
    cardBorder: "#C6EDD0",
    ringStart: "#A7F3BE",
  },
  dark: {
    background: "#090B09",
    surface: "#171B17",
    surfaceAlt: "#232823",
    border: "#323832",
    text: "#F4F7F4",
    textSecondary: "#B1BAB1",
    accent: "#4ADE80",
    accentText: "#052E14",
    accentSoft: "#163A22",
    link: "#4ADE80",
    warningText: "#FBBF24",
    danger: "#FF5C5F",
    warning: "#FBBF24",
    water: "#38BDF8",
    neutralBar: "#9AA59A",
    track: "#2A2F2A",
    // На темном фоне тень почти не видна — карточку выделяет светлая рамка и глубокая тень
    elevation: {
      borderWidth: 1,
      borderColor: "#2A312A",
      shadowColor: "#000000",
      shadowOpacity: 0.6,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 6,
    },
    glow: {
      shadowColor: "#4ADE80",
      shadowOpacity: 0.23,
      shadowRadius: 11,
      shadowOffset: { width: 0, height: 3 },
      elevation: 5,
    },
    macro: { protein: "#60A5FA", fat: "#F472B6", carbs: "#A78BFA" },
    card: "#0F2516",
    cardBorder: "#1D4A2B",
    ringStart: "#16A34A",
  },
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 14, lg: 22, pill: 999 } as const;

/** Основной текст не меньше 14 pt, подписи графиков — не меньше 12 pt. */
export const font = {
  caption: 12,
  small: 14,
  body: 16,
  title: 20,
  heading: 26,
  display: 40,
} as const;

/** Минимальная область нажатия. */
export const HIT = 44;

/** Цветное свечение под яркими значками и кнопками, как у кнопки «Войти». */
export function glowOf(color: string): ViewStyle {
  return { shadowColor: color, shadowOpacity: 0.32, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 };
}

export function statusColor(p: Palette, status: ProgressStatus): string {
  switch (status) {
    case "ok":
      return p.accent;
    case "warning":
      return p.warning;
    case "over":
      return p.danger;
    default:
      return p.neutralBar;
  }
}
