// Быстрое добавление калорий без выбора продукта (ФТ.02).
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { MEAL_LABELS, type MealType } from "@nutribalance/shared";
import { Button, Field, Notice, Row, Screen, Txt } from "@/components/ui";
import { parseNumber } from "@/lib/format";
import { addQuickEntry } from "@/local/actions";
import { spacing } from "@/theme";

export default function QuickAddScreen() {
  const { meal, date } = useLocalSearchParams<{ meal: MealType; date: string }>();
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [protein, setProtein] = useState("");
  const [fat, setFat] = useState("");
  const [carbs, setCarbs] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const value = parseNumber(kcal);
    if (value == null || value <= 0 || value > 10000) {
      setError("Укажите калории от 1 до 10 000");
      return;
    }
    const macro = (v: string) => Math.max(0, parseNumber(v) ?? 0);
    await addQuickEntry({ date, mealType: meal, name, kcal: value, protein: macro(protein), fat: macro(fat), carbs: macro(carbs) });
    router.dismissTo({ pathname: "/meal/[meal]", params: { meal, date } });
  }

  return (
    <Screen scroll>
      <Txt secondary>
        Например, «перекусил примерно на 300 ккал» — запись попадет в «{MEAL_LABELS[meal]}».
      </Txt>
      <Field label="Название (необязательно)" value={name} onChangeText={setName} placeholder="Быстрое добавление" />
      <Field label="Калории" suffix="ккал" value={kcal} onChangeText={setKcal} keyboardType="decimal-pad" autoFocus />
      <Row gap={spacing.sm}>
        <View style={{ flex: 1 }}>
          <Field label="Белки" suffix="г" value={protein} onChangeText={setProtein} keyboardType="decimal-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Жиры" suffix="г" value={fat} onChangeText={setFat} keyboardType="decimal-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Углеводы" suffix="г" value={carbs} onChangeText={setCarbs} keyboardType="decimal-pad" />
        </View>
      </Row>
      {error && <Notice tone="danger" text={error} />}
      <Button title="Добавить" onPress={save} />
    </Screen>
  );
}
