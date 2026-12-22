// Учет воды (ФТ.05): стакан, ручной ввод, отмена записи.
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { confirmAction } from "@/lib/confirm";
import { Button, Card, Field, IconButton, ListItem, Notice, ProgressBar, Row, Screen, Txt } from "@/components/ui";
import { parseNumber } from "@/lib/format";
import { addWater, deleteWater } from "@/local/actions";
import { useDay, useLocalQuery } from "@/local/hooks";
import * as repo from "@/local/repo";
import { spacing, usePalette } from "@/theme";

export default function WaterScreen() {
  const p = usePalette();
  const { date } = useLocalSearchParams<{ date: string }>();
  const { day } = useDay(date);
  const { data: entries = [] } = useLocalQuery(() => repo.waterOn(date), [date]);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);

  const glass = day?.glassMl ?? 250;

  async function addManual() {
    const value = parseNumber(amount);
    if (value == null || value < 1 || value > 5000) {
      setError("Введите объем от 1 до 5000 мл");
      return;
    }
    setError(null);
    setAmount("");
    await addWater(date, Math.round(value));
  }

  return (
    <Screen scroll>
      <Card>
        <Txt variant="heading">
          {day?.waterMl ?? 0} / {day?.waterTargetMl ?? 2000} мл
        </Txt>
        <ProgressBar value={day?.waterMl ?? 0} max={day?.waterTargetMl ?? 2000} color={p.water} height={12} />
      </Card>
      <Row gap={spacing.sm}>
        <Button title={`+ Стакан ${glass} мл`} icon="water-outline" style={{ flex: 1 }} onPress={() => void addWater(date, glass)} />
      </Row>
      <Row gap={spacing.sm} style={{ alignItems: "flex-end" }}>
        <Field
          label="Свой объем"
          suffix="мл"
          value={amount}
          onChangeText={setAmount}
          keyboardType="number-pad"
          onSubmitEditing={addManual}
          style={{ minWidth: 120 }}
        />
        <Button title="Добавить" variant="secondary" onPress={addManual} />
      </Row>
      {error && <Notice tone="danger" text={error} />}

      <Txt bold>Записи за день</Txt>
      {entries.length === 0 && <Txt secondary>Пока ничего не выпито</Txt>}
      {entries.map((w) => (
        <ListItem
          key={w.id}
          icon="water-outline"
          title={`${w.amountMl} мл`}
          subtitle={new Date(w.loggedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
          right={
            <IconButton
              icon="trash-outline"
              label={`Удалить ${w.amountMl} мл`}
              color={p.danger}
              onPress={() =>
                confirmAction({
                  title: "Удалить запись?",
                  message: `${w.amountMl} мл`,
                  confirmText: "Удалить",
                  onConfirm: () => void deleteWater(w.id, date),
                })
              }
            />
          }
        />
      ))}
    </Screen>
  );
}
