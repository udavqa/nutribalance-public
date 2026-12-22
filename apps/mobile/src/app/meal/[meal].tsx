// Детализация приема пищи (ФТ.02): продукты, изменение порции, удаление, повтор вчерашнего приема.
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Alert, View } from "react-native";
import { addDays, MEAL_LABELS, sumNutrients, type MealType } from "@nutribalance/shared";
import { Button, Card, Empty, IconButton, ListItem, Row, Screen, Txt } from "@/components/ui";
import { goToDiary } from "@/components/HomeButton";
import { confirmAction } from "@/lib/confirm";
import { dayLabel, grams, kcal } from "@/lib/format";
import { copyMeal, deleteEntry } from "@/local/actions";
import { useLocalQuery, useToday } from "@/local/hooks";
import * as repo from "@/local/repo";
import { spacing, usePalette } from "@/theme";
import type { DiaryEntry } from "@/api/types";

function portionText(e: DiaryEntry): string {
  if (e.grams === 0) return "быстрое добавление";
  if (e.unit === "pcs") return `${grams(e.quantity)} шт. (${grams(e.grams)} г)`;
  return `${grams(e.quantity)} ${e.unit === "ml" ? "мл" : "г"}`;
}

export default function MealScreen() {
  const p = usePalette();
  const today = useToday();
  const { meal, date } = useLocalSearchParams<{ meal: MealType; date: string }>();
  const { data: entries = [] } = useLocalQuery(
    async () => (await repo.entriesOn(date)).filter((e) => e.mealType === meal),
    [date, meal],
  );
  const yesterday = addDays(date, -1);
  const { data: yesterdayCount = 0 } = useLocalQuery(
    async () => (await repo.entriesOn(yesterday)).filter((e) => e.mealType === meal).length,
    [yesterday, meal],
  );
  const total = sumNutrients(entries);

  function confirmDelete(e: DiaryEntry) {
    confirmAction({ title: "Удалить запись?", message: e.name, confirmText: "Удалить", onConfirm: () => void deleteEntry(e) });
  }

  async function repeatYesterday() {
    const n = await copyMeal({ date: yesterday, meal }, { date, meal });
    if (!n) Alert.alert("Вчера в этом приеме пищи ничего не было");
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: `${MEAL_LABELS[meal]} · ${dayLabel(date, today)}` }} />
      <Card>
        <Txt variant="heading">{kcal(total.kcal)} ккал</Txt>
        <Txt secondary>
          Б {grams(total.protein)} г · Ж {grams(total.fat)} г · У {grams(total.carbs)} г
        </Txt>
      </Card>

      {entries.length === 0 ? (
        <Empty
          icon="restaurant-outline"
          title={`Добавьте первый продукт в «${MEAL_LABELS[meal]}»`}
          text="Найдите его по названию, отсканируйте штрих-код или повторите вчерашний прием"
        />
      ) : (
        entries.map((e) => (
          <ListItem
            key={e.id}
            title={e.name}
            subtitle={`${portionText(e)} · ${kcal(e.kcal)} ккал · Б ${grams(e.protein)} Ж ${grams(e.fat)} У ${grams(e.carbs)}`}
            onPress={() =>
              router.push({ pathname: "/add/portion", params: { entryId: e.id, date, meal, productId: e.productId ?? "" } })
            }
            right={<IconButton icon="trash-outline" label={`Удалить ${e.name}`} color={p.danger} onPress={() => confirmDelete(e)} />}
          />
        ))
      )}

      <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
        <Button title="Добавить продукт" icon="add" onPress={() => router.push({ pathname: "/add", params: { meal, date } })} />
        <Row gap={spacing.sm}>
          <Button
            title="Быстро: ккал"
            variant="secondary"
            icon="flash-outline"
            style={{ flex: 1 }}
            onPress={() => router.push({ pathname: "/add/quick", params: { meal, date } })}
          />
          {yesterdayCount > 0 && (
            <Button title="Как вчера" variant="secondary" icon="repeat" style={{ flex: 1 }} onPress={repeatYesterday} />
          )}
        </Row>
        {entries.length > 0 && <Button title="Готово — в дневник" variant="ghost" icon="home" onPress={goToDiary} />}
      </View>
    </Screen>
  );
}
