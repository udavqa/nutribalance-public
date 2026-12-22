// Учет физической активности (ФТ.06): вид, интенсивность, длительность, расчет калорий.
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { confirmAction } from "@/lib/confirm";
import { activityKcal, type Intensity } from "@nutribalance/shared";
import { useActivityTypesQuery } from "@/api/endpoints";
import type { ActivityType } from "@/api/types";
import { Button, Card, Field, IconButton, ListItem, Notice, Screen, Segmented, Txt } from "@/components/ui";
import { kcal, parseNumber } from "@/lib/format";
import { addActivity, deleteActivity, metFor } from "@/local/actions";
import { useActivityTypes, useCachedProfile, useLocalQuery } from "@/local/hooks";
import * as repo from "@/local/repo";
import { spacing, usePalette } from "@/theme";

const INTENSITY: { value: Intensity; label: string }[] = [
  { value: "light", label: "Легкая" },
  { value: "moderate", label: "Средняя" },
  { value: "high", label: "Высокая" },
];

export default function ActivityScreen() {
  const p = usePalette();
  const { date } = useLocalSearchParams<{ date: string }>();
  const cachedTypes = useActivityTypes().data ?? [];
  const remoteTypes = useActivityTypesQuery(undefined, { skip: cachedTypes.length > 0 }).data?.items ?? [];
  const types: ActivityType[] = cachedTypes.length ? cachedTypes : remoteTypes;
  const profile = useCachedProfile().data?.profile;
  const { data: items = [] } = useLocalQuery(() => repo.activitiesOn(date), [date]);
  const { data: weight } = useLocalQuery(() => repo.latestWeight(date), [date]);

  const [typeId, setTypeId] = useState<string | null>(null);
  const [intensity, setIntensity] = useState<Intensity>("moderate");
  const [minutes, setMinutes] = useState("30");
  const [error, setError] = useState<string | null>(null);

  const type = types.find((t) => t.id === typeId) ?? null;
  const duration = parseNumber(minutes);
  const weightKg = weight ?? profile?.weightKg ?? null;
  const preview = type && duration && weightKg ? activityKcal(metFor(type, intensity), weightKg, duration) : null;

  async function save() {
    if (!type) {
      setError("Выберите вид активности");
      return;
    }
    if (!duration || duration < 1 || duration > 600 || !Number.isInteger(duration)) {
      setError("Продолжительность — целое число минут от 1 до 600");
      return;
    }
    setError(null);
    try {
      await addActivity({ date, type, intensity, durationMin: duration });
      setTypeId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    }
  }

  return (
    <Screen scroll>
      {items.length > 0 && (
        <>
          <Txt bold>За день</Txt>
          {items.map((a) => (
            <ListItem
              key={a.id}
              icon="barbell-outline"
              title={a.name}
              subtitle={`${a.durationMin} мин · ${INTENSITY.find((i) => i.value === a.intensity)?.label.toLowerCase()} · ${kcal(a.kcal)} ккал`}
              right={
                <IconButton
                  icon="trash-outline"
                  label={`Удалить ${a.name}`}
                  color={p.danger}
                  onPress={() =>
                    confirmAction({
                      title: "Удалить тренировку?",
                      message: a.name,
                      confirmText: "Удалить",
                      onConfirm: () => void deleteActivity(a.id, date),
                    })
                  }
                />
              }
            />
          ))}
        </>
      )}

      <Txt bold>Добавить тренировку</Txt>
      {types.length === 0 && <Txt secondary>Справочник загрузится при подключении к интернету</Txt>}
      <View style={{ gap: spacing.sm }}>
        {types.map((t) => (
          <ListItem
            key={t.id}
            title={t.name}
            onPress={() => setTypeId(t.id)}
            right={
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  borderWidth: 2,
                  borderColor: p.accent,
                  backgroundColor: typeId === t.id ? p.accent : "transparent",
                }}
              />
            }
          />
        ))}
      </View>
      <Txt bold>Интенсивность</Txt>
      <Segmented value={intensity} onChange={setIntensity} options={INTENSITY} />
      <Field label="Продолжительность" suffix="мин" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />

      {preview != null && (
        <Card>
          <Txt variant="small" secondary>
            Будет затрачено
          </Txt>
          <Txt variant="heading">{kcal(preview)} ккал</Txt>
          <Txt variant="small" secondary>
            {profile?.countActivity === false
              ? "Учет тренировок в норме выключен в профиле"
              : "Дневной лимит калорий увеличится на это значение"}
          </Txt>
        </Card>
      )}
      {error && <Notice tone="danger" text={error} />}
      <Button title="Добавить" onPress={save} disabled={!type} />
      <Txt variant="caption" secondary center>
        Расчет: (MET − 1) × вес × время. Энергия покоя уже учтена в суточной норме.
      </Txt>
    </Screen>
  );
}
