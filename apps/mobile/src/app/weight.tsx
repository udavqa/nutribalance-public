// Взвешивания (ФТ.07): новая запись и удаление ошибочных. Работает без сети, норма пересчитывается сразу.
import { router } from "expo-router";
import { useState } from "react";
import { toIsoDate } from "@nutribalance/shared";
import { DateField } from "@/components/DateField";
import { Button, Field, IconButton, ListItem, Notice, Screen, Txt } from "@/components/ui";
import { confirmAction } from "@/lib/confirm";
import { decimal, longDate, parseNumber } from "@/lib/format";
import { addWeight, deleteWeight } from "@/local/actions";
import { useLocalQuery } from "@/local/hooks";
import * as repo from "@/local/repo";
import { usePalette } from "@/theme";

export default function WeightScreen() {
  const p = usePalette();
  const today = toIsoDate(new Date());
  const { data: entries = [] } = useLocalQuery(() => repo.weightEntries(), []);
  const [weight, setWeight] = useState("");
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const value = parseNumber(weight);
    if (value == null || value < 30 || value > 300) {
      setError("Вес — от 30 до 300 кг");
      return;
    }
    if (date > today) {
      setError("Нельзя указать будущую дату");
      return;
    }
    await addWeight(date, value);
    router.back();
  }

  function remove(id: string, entryDate: string, kg: number) {
    confirmAction({
      title: "Удалить взвешивание?",
      message: `${longDate(entryDate)}: ${decimal(kg)} кг`,
      confirmText: "Удалить",
      onConfirm: () => deleteWeight(id, entryDate).catch((e: Error) => setError(e.message)),
    });
  }

  return (
    <Screen scroll>
      <Field label="Вес" suffix="кг" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" autoFocus />
      <DateField label="Дата" value={date} onChange={setDate} initial={today} max={today} />
      {error && <Notice tone="danger" text={error} />}
      <Button title="Сохранить" onPress={save} />
      <Txt variant="small" secondary center>
        Последнее взвешивание становится текущим весом, и суточная норма пересчитывается
      </Txt>

      {entries.length > 0 && <Txt bold>История</Txt>}
      {entries.map((e) => (
        <ListItem
          key={e.id}
          icon="scale-outline"
          title={`${decimal(e.weightKg)} кг`}
          subtitle={longDate(e.date)}
          right={
            entries.length > 1 ? (
              <IconButton
                icon="trash-outline"
                label={`Удалить взвешивание ${longDate(e.date)}`}
                color={p.danger}
                onPress={() => remove(e.id, e.date, e.weightKg)}
              />
            ) : undefined
          }
        />
      ))}
    </Screen>
  );
}
