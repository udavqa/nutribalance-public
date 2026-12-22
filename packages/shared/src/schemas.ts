// Схемы проверки данных API — общие для сервера и форм приложения.
import { z } from "zod";
import { ageOn, isIsoDate, toIsoDate } from "./dates";
import { PACE_OPTIONS } from "./nutrition";

export const MEAL_TYPES = ["breakfast", "lunch", "dinner", "snack"] as const;
export type MealType = (typeof MEAL_TYPES)[number];
export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: "Завтрак",
  lunch: "Обед",
  dinner: "Ужин",
  snack: "Перекус",
};

export const INTENSITIES = ["light", "moderate", "high"] as const;
export type Intensity = (typeof INTENSITIES)[number];

export const MIN_AGE = 16;
export const MAX_AGE = 100;

const isoDate = z.string().refine(isIsoDate, "Дата в формате ГГГГ-ММ-ДД");
const id = z.uuid();
const kcal = z.number().min(0).max(900);
const macro = z.number().min(0).max(100);
const timestamp = z.iso.datetime({ offset: true });

export const sexSchema = z.enum(["male", "female"]);
export const goalSchema = z.enum(["lose", "maintain", "gain"]);
export const activityLevelSchema = z.enum(["minimal", "light", "moderate", "high", "very_high"]);
export const mealTypeSchema = z.enum(MEAL_TYPES);
export const portionUnitSchema = z.enum(["g", "ml", "pcs"]);
export const intensitySchema = z.enum(INTENSITIES);

// --- Авторизация ---

export const registerSchema = z.object({
  email: z.email("Некорректный email").transform((v) => v.trim().toLowerCase()),
  password: z.string().min(8, "Пароль — не менее 8 символов").max(128),
  consent: z.literal(true, "Нужно согласие на обработку персональных данных"),
  timezone: z.string().min(1).max(64).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.email("Некорректный email").transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1).max(128),
  device: z.string().max(100).optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(20) });

// --- Профиль ---

export const profileSchema = z.object({
  sex: sexSchema,
  birthDate: isoDate.refine((d) => {
    const age = ageOn(d, toIsoDate(new Date()));
    return age >= MIN_AGE && age <= MAX_AGE;
  }, `Введите корректный возраст (от ${MIN_AGE} лет)`),
  heightCm: z.number().min(100, "Рост от 100 до 250 см").max(250, "Рост от 100 до 250 см"),
  /** Текущий вес: при сохранении создается запись взвешивания. */
  weightKg: z.number().min(30, "Вес от 30 до 300 кг").max(300, "Вес от 30 до 300 кг"),
  targetWeightKg: z.number().min(30).max(300),
  activityLevel: activityLevelSchema,
  goal: goalSchema,
  paceKgPerWeek: z.union([z.literal(PACE_OPTIONS[0]), z.literal(PACE_OPTIONS[1]), z.literal(PACE_OPTIONS[2])]),
  kcalOverride: z.number().int().min(800).max(6000).nullable().optional(),
  proteinOverride: macroTarget().nullable().optional(),
  fatOverride: macroTarget().nullable().optional(),
  carbsOverride: macroTarget().nullable().optional(),
  waterTargetMl: z.number().int().min(500).max(6000).nullable().optional(),
  glassMl: z.number().int().min(50).max(1000).optional(),
  countActivity: z.boolean().optional(),
  timezone: z.string().min(1).max(64).optional(),
});
export type ProfileInput = z.infer<typeof profileSchema>;

function macroTarget() {
  return z.number().min(0).max(1000);
}

// --- Продукты ---

export const nutrientsPer100Schema = z
  .object({ kcal, protein: macro, fat: macro, carbs: macro })
  .refine((p) => p.protein + p.fat + p.carbs <= 100, {
    message: "Сумма белков, жиров и углеводов не может превышать 100 г на 100 г",
    path: ["carbs"],
  });

export const productCreateSchema = nutrientsPer100Schema.safeExtend({
  name: z.string().trim().min(1, "Введите название").max(200),
  brand: z.string().trim().max(200).nullable().optional(),
  barcode: z.string().trim().max(64).nullable().optional(),
  pieceWeightG: z.number().positive().max(5000).nullable().optional(),
});
export type ProductCreateInput = z.infer<typeof productCreateSchema>;

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2, "Введите не менее 2 символов").max(100),
  page: z.coerce.number().int().min(1).max(100).default(1),
});

export const favoriteSchema = z.object({ productId: id });

// --- Дневник ---

export const diaryEntryCreateSchema = z
  .object({
    id,
    date: isoDate,
    mealType: mealTypeSchema,
    productId: id.nullable().optional(),
    /** Количество и единица — для записи с продуктом. */
    quantity: z.number().positive().max(10000).optional(),
    unit: portionUnitSchema.optional(),
    /** Значения с этикетки только для этой записи, без правки каталога. */
    per100Override: nutrientsPer100Schema.optional(),
    /** При повторе приёма пищи сохраняется снимок из собственной записи. */
    copyFromEntryId: id.optional(),
    /** Быстрое добавление калорий без продукта: значения на всю порцию. */
    quick: z
      .object({
        name: z.string().trim().max(100).optional(),
        kcal: z.number().min(0).max(10000),
        protein: z.number().min(0).max(1000).default(0),
        fat: z.number().min(0).max(1000).default(0),
        carbs: z.number().min(0).max(1000).default(0),
      })
      .nullable()
      .optional(),
    updatedAt: timestamp.optional(),
  })
  .refine((e) => Boolean(e.productId) !== Boolean(e.quick), {
    message: "Укажите продукт или быстрое добавление калорий",
    path: ["productId"],
  })
  .refine((e) => !e.per100Override || (e.productId && !e.copyFromEntryId), {
    message: "Исправить КБЖУ можно только при добавлении продукта",
    path: ["per100Override"],
  })
  .refine((e) => !e.copyFromEntryId || (e.productId && e.copyFromEntryId !== e.id), {
    message: "Для копирования нужна другая запись с продуктом",
    path: ["copyFromEntryId"],
  })
  .refine((e) => !e.productId || (e.quantity !== undefined && e.unit !== undefined), {
    message: "Укажите размер порции",
    path: ["quantity"],
  });
export type DiaryEntryCreateInput = z.infer<typeof diaryEntryCreateSchema>;

export const diaryEntryUpdateSchema = z.object({
  quantity: z.number().positive().max(10000).optional(),
  unit: portionUnitSchema.optional(),
  mealType: mealTypeSchema.optional(),
  updatedAt: timestamp.optional(),
});

export const diaryCopySchema = z.object({
  fromDate: isoDate,
  fromMeal: mealTypeSchema,
  toDate: isoDate,
  toMeal: mealTypeSchema,
});

export const dateQuerySchema = z.object({ date: isoDate });

export const periodSchema = z.enum(["week", "month", "all"]);
export const periodQuerySchema = z.object({ period: periodSchema.default("week") });

// --- Вода, активность, вес ---

export const waterCreateSchema = z.object({
  id,
  date: isoDate,
  amountMl: z.number().int().min(1).max(5000),
  loggedAt: timestamp.optional(),
});

export const activityCreateSchema = z.object({
  id,
  date: isoDate,
  activityTypeId: z.string().min(1).max(50),
  intensity: intensitySchema,
  durationMin: z.number().int().min(1).max(600),
  updatedAt: timestamp.optional(),
});

export const weightCreateSchema = z.object({
  id,
  date: isoDate,
  weightKg: z.number().min(30).max(300),
});

// --- Администрирование ---

export const moderationListSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).default("pending"),
  page: z.coerce.number().int().min(1).default(1),
});

export const rejectSchema = z.object({ reason: z.string().trim().min(3).max(500) });
