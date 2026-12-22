// Анкета (ФТ.01): первый вход и редактирование профиля. Норма пересчитывается сразу при вводе.
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";
import {
  addDays,
  computeNorms,
  MAX_AGE,
  MIN_AGE,
  PACE_OPTIONS,
  profileSchema,
  toIsoDate,
  type ActivityLevel,
  type Goal,
  type Sex,
} from "@nutribalance/shared";
import { errorMessage, useSaveProfileMutation } from "@/api/endpoints";
import type { Profile } from "@/api/types";
import { DateField } from "@/components/DateField";
import { Button, Card, Field, ListItem, Loading, Notice, Row, Screen, Segmented, Txt } from "@/components/ui";
import { decimal, grams, kcal, parseNumber } from "@/lib/format";
import { useCachedProfile } from "@/local/hooks";
import { profileSaved } from "@/local/session";
import { useAppSelector } from "@/store";
import { spacing, usePalette } from "@/theme";

const ACTIVITY: { value: ActivityLevel; title: string; subtitle: string }[] = [
  { value: "minimal", title: "Минимальная", subtitle: "Сидячая работа, без тренировок" },
  { value: "light", title: "Легкая", subtitle: "1–3 тренировки в неделю" },
  { value: "moderate", title: "Средняя", subtitle: "3–5 тренировок в неделю" },
  { value: "high", title: "Высокая", subtitle: "6–7 тренировок в неделю" },
  { value: "very_high", title: "Очень высокая", subtitle: "Физическая работа или 2 тренировки в день" },
];

export default function OnboardingScreen() {
  const { hasProfile, user } = useAppSelector((s) => s.auth);
  const { data, loading } = useCachedProfile();
  if (hasProfile && loading) return <Loading />;
  if (hasProfile && !data?.profile) {
    return <Screen><Notice tone="danger" text="Не удалось загрузить анкету. Вернитесь в профиль и повторите попытку." /></Screen>;
  }
  return <ProfileForm key={user?.id} cached={hasProfile ? data?.profile ?? null : null} />;
}

function ProfileForm({ cached }: { cached: Profile | null }) {
  const p = usePalette();
  const hasProfile = cached !== null;
  const [save, { isLoading }] = useSaveProfileMutation();
  const today = toIsoDate(new Date());

  // Обновление кэша того же пользователя сохраняет введённые значения.
  const [sex, setSex] = useState<Sex>(cached?.sex ?? "female");
  const [birth, setBirth] = useState(cached?.birthDate ?? "");
  const [height, setHeight] = useState(cached ? String(cached.heightCm) : "");
  const [weight, setWeight] = useState(cached ? String(cached.weightKg) : "");
  const [target, setTarget] = useState(cached ? String(cached.targetWeightKg) : "");
  const [activity, setActivity] = useState<ActivityLevel>(cached?.activityLevel ?? "light");
  const [goal, setGoal] = useState<Goal>(cached?.goal ?? "lose");
  const [pace, setPace] = useState(cached?.paceKgPerWeek ?? 0.5);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const input = {
    sex,
    birthDate: birth,
    heightCm: parseNumber(height) ?? NaN,
    weightKg: parseNumber(weight) ?? NaN,
    targetWeightKg: parseNumber(target) ?? (goal === "maintain" ? parseNumber(weight) ?? NaN : NaN),
    activityLevel: activity,
    goal,
    paceKgPerWeek: pace as 0.25 | 0.5 | 0.75,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    // Ручная норма и настройки сохраняются при редактировании анкеты
    ...(cached && {
      kcalOverride: cached.kcalOverride,
      proteinOverride: cached.proteinOverride,
      fatOverride: cached.fatOverride,
      carbsOverride: cached.carbsOverride,
      waterTargetMl: cached.waterTargetMl,
      glassMl: cached.glassMl,
      countActivity: cached.countActivity,
    }),
  };
  const parsed = profileSchema.safeParse(input);

  const preview = useMemo(() => {
    if (!parsed.success) return null;
    return computeNorms({ ...parsed.data, kcalOverride: null, proteinOverride: null, fatOverride: null, carbsOverride: null }, toIsoDate(new Date()));
  }, [parsed.success, parsed.data]);

  async function submit() {
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      return;
    }
    setErrors({});
    setFormError(null);
    const res = await save(parsed.data);
    if ("error" in res) {
      setFormError(errorMessage(res.error));
      return;
    }
    await profileSaved(res.data);
    if (hasProfile) router.back();
    else router.replace("/");
  }

  return (
    <Screen scroll>
      {!hasProfile && (
        <Txt secondary>Расскажите о себе — NutriBalance рассчитает суточную норму калорий, БЖУ и воды.</Txt>
      )}

      <Txt bold>Пол</Txt>
      <Segmented
        value={sex}
        onChange={setSex}
        options={[
          { value: "female", label: "Женский" },
          { value: "male", label: "Мужской" },
        ]}
      />
      <DateField
        label="Дата рождения"
        value={birth || null}
        onChange={setBirth}
        initial={addDays(today, -365 * 25)}
        min={addDays(today, -365 * MAX_AGE)}
        max={addDays(today, -365 * MIN_AGE)}
        error={errors.birthDate}
      />
      <Row gap={spacing.md}>
        <View style={{ flex: 1 }}>
          <Field label="Рост" suffix="см" value={height} onChangeText={setHeight} keyboardType="decimal-pad" error={errors.heightCm} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Вес" suffix="кг" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" error={errors.weightKg} />
        </View>
      </Row>

      <Txt bold>Цель</Txt>
      <Segmented
        value={goal}
        onChange={setGoal}
        options={[
          { value: "lose", label: "Похудение" },
          { value: "maintain", label: "Поддержание" },
          { value: "gain", label: "Набор массы" },
        ]}
      />
      {goal !== "maintain" && (
        <>
          <Field
            label="Целевой вес"
            suffix="кг"
            value={target}
            onChangeText={setTarget}
            keyboardType="decimal-pad"
            error={errors.targetWeightKg}
          />
          <Txt bold>Темп, кг в неделю</Txt>
          <Segmented
            value={pace}
            onChange={setPace}
            options={PACE_OPTIONS.map((v) => ({ value: v, label: decimal(v, 2) }))}
          />
        </>
      )}

      <Txt bold>Уровень активности</Txt>
      {ACTIVITY.map((a) => (
        <ListItem
          key={a.value}
          title={a.title}
          subtitle={a.subtitle}
          onPress={() => setActivity(a.value)}
          right={<View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: p.accent, backgroundColor: activity === a.value ? p.accent : "transparent" }} />}
        />
      ))}

      {preview && (
        <Card>
          <Txt variant="small" secondary>
            Ваша норма
          </Txt>
          <Txt variant="heading">{kcal(preview.kcal)} ккал</Txt>
          <Txt>
            Белки {grams(preview.protein)} г · Жиры {grams(preview.fat)} г · Углеводы {grams(preview.carbs)} г
          </Txt>
          <Txt variant="small" secondary>
            Вода {preview.waterMl} мл · базовый обмен {kcal(preview.bmr)} ккал
          </Txt>
          {preview.raisedToMinimum && (
            <Notice tone="warning" text="Расчет дал слишком низкую норму, поэтому используется безопасный минимум." />
          )}
        </Card>
      )}

      {formError && <Notice tone="danger" text={formError} icon="alert-circle-outline" />}
      <Button title={hasProfile ? "Сохранить" : "Рассчитать норму"} onPress={submit} loading={isLoading} />
      <Txt variant="small" secondary center>
        Расчет по формуле Миффлина — Сан Жеора носит информационный характер и не является медицинской рекомендацией
      </Txt>
    </Screen>
  );
}
