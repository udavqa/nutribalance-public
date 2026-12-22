// Ответы API (apps/api). Числа КБЖУ приходят без округления — округление только при показе.
import type {
  ActivityLevel,
  Goal,
  Intensity,
  IsoDate,
  MealType,
  Norms,
  PortionUnit,
  ProgressStatus,
  Sex,
} from "@nutribalance/shared";

export interface User {
  id: string;
  email: string;
  role: "user" | "admin";
  timezone: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface Profile {
  sex: Sex;
  birthDate: IsoDate;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  paceKgPerWeek: number;
  kcalOverride: number | null;
  proteinOverride: number | null;
  fatOverride: number | null;
  carbsOverride: number | null;
  waterTargetMl: number | null;
  glassMl: number;
  countActivity: boolean;
  bmi: number;
  goalForecastDate: IsoDate | null;
}

export interface ProfileResponse {
  user: User;
  today: IsoDate;
  profile: Profile | null;
  norms: Norms | null;
}

export interface Product {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  pieceWeightG: number | null;
  packageSize: string | null;
  source: "base" | "off" | "user";
  status: "private" | "pending" | "approved" | "rejected";
  quality: "ok" | "suspicious";
  rejectReason: string | null;
  isOwn: boolean;
  authorEmail?: string | null;
}

export interface SearchResponse {
  items: Product[];
  page: number;
  hasMore: boolean;
}

export interface BarcodeResponse {
  product: Product;
  from: "database" | "open_food_facts";
}

export interface BarcodeNotFoundDetails {
  prefill: { barcode: string; name: string | null; brand: string | null };
  offUnavailable: boolean;
}

export interface DiaryEntry {
  id: string;
  date: IsoDate;
  mealType: MealType;
  productId: string | null;
  name: string;
  quantity: number;
  unit: PortionUnit;
  grams: number;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  updatedAt: string;
}

export interface WaterEntry {
  id: string;
  date: IsoDate;
  amountMl: number;
  loggedAt: string;
}

export interface ActivityType {
  id: string;
  name: string;
  met: Record<Intensity, number>;
}

export interface Activity {
  id: string;
  date: IsoDate;
  activityTypeId: string;
  name: string;
  intensity: Intensity;
  durationMin: number;
  kcal: number;
  updatedAt: string;
}

export interface WeightEntry {
  id: string;
  date: IsoDate;
  weightKg: number;
}

export type Period = "week" | "month" | "all";

export interface CaloriesStats {
  period: Period;
  normKcal: number;
  days: { date: IsoDate; kcal: number }[];
}

export interface StatsSummary {
  period: Period;
  daysLogged: number;
  average: { kcal: number; protein: number; fat: number; carbs: number };
  streak: number;
}

export interface ModerationList {
  items: Product[];
  page: number;
  total: number;
}

export type { ProgressStatus };
