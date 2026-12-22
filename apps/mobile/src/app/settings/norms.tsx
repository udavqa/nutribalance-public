// Ручная корректировка нормы (ФТ.01, раздел 8 ТЗ) и настройки воды и тренировок.
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { profileSchema } from "@nutribalance/shared";
import { errorMessage, useSaveProfileMutation } from "@/api/endpoints";
import type { Profile } from "@/api/types";
import { Button, Field, Loading, Notice, Row, Screen, Txt } from "@/components/ui";
import { parseNumber } from "@/lib/format";
import { useCachedProfile } from "@/local/hooks";
import { profileSaved } from "@/local/session";
import { spacing, usePalette } from "@/theme";

const text = (v: number | null | undefined) => (v == null ? "" : String(v));

export default function NormsScreen() {
  const { data, loading } = useCachedProfile();
  if (loading) return <Loading />;
  if (!data?.profile) {
    return <Screen><Notice tone="danger" text="Не удалось загрузить настройки. Вернитесь в профиль и повторите попытку." /></Screen>;
  }
  return <NormsForm key={data.user.id} profile={data.profile} />;
}

function NormsForm({ profile }: { profile: Profile }) {
  const p = usePalette();
  const [save, { isLoading }] = useSaveProfileMutation();
  const [kcal, setKcal] = useState(text(profile.kcalOverride));
  const [protein, setProtein] = useState(text(profile.proteinOverride));
  const [fat, setFat] = useState(text(profile.fatOverride));
  const [carbs, setCarbs] = useState(text(profile.carbsOverride));
  const [water, setWater] = useState(text(profile.waterTargetMl));
  const [glass, setGlass] = useState(String(profile.glassMl));
  const [countActivity, setCountActivity] = useState(profile.countActivity);
  const [error, setError] = useState<string | null>(null);

  const optional = (v: string) => (v.trim() ? (parseNumber(v) ?? NaN) : null);

  async function submit() {
    const parsed = profileSchema.safeParse({
      sex: profile.sex,
      birthDate: profile.birthDate,
      heightCm: profile.heightCm,
      weightKg: profile.weightKg,
      targetWeightKg: profile.targetWeightKg,
      activityLevel: profile.activityLevel,
      goal: profile.goal,
      paceKgPerWeek: profile.paceKgPerWeek,
      kcalOverride: optional(kcal),
      proteinOverride: optional(protein),
      fatOverride: optional(fat),
      carbsOverride: optional(carbs),
      waterTargetMl: optional(water),
      glassMl: parseNumber(glass) ?? NaN,
      countActivity,
    });
    if (!parsed.success) {
      setError(
        "Проверьте значения: калории — целое число от 800 до 6000, вода — от 500 до 6000 мл, стакан — от 50 до 1000 мл",
      );
      return;
    }
    setError(null);
    const res = await save(parsed.data);
    if ("error" in res) {
      setError(errorMessage(res.error));
      return;
    }
    await profileSaved(res.data);
    router.back();
  }

  return (
    <Screen scroll>
      <Txt secondary>
        Формула может ошибаться для спортсменов или при заболеваниях. Пустое поле — значение рассчитывается автоматически.
      </Txt>
      <Field label="Калории в день" suffix="ккал" value={kcal} onChangeText={setKcal} keyboardType="number-pad" placeholder="авто" />
      <Row gap={spacing.sm}>
        <View style={{ flex: 1 }}>
          <Field label="Белки" suffix="г" value={protein} onChangeText={setProtein} keyboardType="decimal-pad" placeholder="авто" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Жиры" suffix="г" value={fat} onChangeText={setFat} keyboardType="decimal-pad" placeholder="авто" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Углеводы" suffix="г" value={carbs} onChangeText={setCarbs} keyboardType="decimal-pad" placeholder="авто" />
        </View>
      </Row>
      <Field label="Вода в день" suffix="мл" value={water} onChangeText={setWater} keyboardType="number-pad" placeholder="авто" />
      <Field label="Объем стакана" suffix="мл" value={glass} onChangeText={setGlass} keyboardType="number-pad" />
      <Pressable onPress={() => setCountActivity(!countActivity)}>
        <Row style={{ paddingVertical: spacing.sm }} gap={spacing.md}>
          <View style={{ flex: 1 }}>
            <Txt>Учитывать тренировки в норме</Txt>
            <Txt variant="small" secondary>
              Сожженные калории увеличивают лимит на день
            </Txt>
          </View>
          <Switch value={countActivity} onValueChange={setCountActivity} trackColor={{ true: p.accent }} />
        </Row>
      </Pressable>
      {error && <Notice tone="danger" text={error} />}
      <Button title="Сохранить" onPress={submit} loading={isLoading} />
    </Screen>
  );
}
