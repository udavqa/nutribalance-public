// Статистика (ФТ.07): график веса, калории по дням, средние значения, стрик.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCaloriesStatsQuery, useStatsSummaryQuery, useWeightQuery } from "@/api/endpoints";
import type { Period } from "@/api/types";
import { CaloriesChart, WeightChart } from "@/components/charts";
import { SyncBadge } from "@/components/diary";
import { Button, Card, Empty, Row, Screen, Segmented, Txt } from "@/components/ui";
import { decimal, grams, kcal, plural } from "@/lib/format";
import { useAppSelector } from "@/store";
import { spacing, usePalette } from "@/theme";

export default function StatsScreen() {
  const p = usePalette();
  const online = useAppSelector((s) => s.sync.online);
  const pending = useAppSelector((s) => s.sync.pending);
  const [period, setPeriod] = useState<Period>("week");
  const weight = useWeightQuery(period);
  const calories = useCaloriesStatsQuery(period);
  const summary = useStatsSummaryQuery(period);
  const refreshing = weight.isFetching || calories.isFetching || summary.isFetching;
  const refetch = () => {
    void weight.refetch();
    void calories.refetch();
    void summary.refetch();
  };

  const points = weight.data?.entries ?? [];
  const last = points[points.length - 1];
  const failed = weight.isError && calories.isError;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: p.background }}>
      <Screen scroll edges={[]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refetch} tintColor={p.accent} />}>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt variant="heading">Статистика</Txt>
          <SyncBadge />
        </Row>
        <Segmented
          value={period}
          onChange={setPeriod}
          options={[
            { value: "week", label: "Неделя" },
            { value: "month", label: "Месяц" },
            { value: "all", label: "Все время" },
          ]}
        />
        {pending > 0 && (
          <Txt variant="small" secondary>
            Часть записей еще не отправлена на сервер — графики обновятся после синхронизации
          </Txt>
        )}

        {failed ? (
          <Empty
            icon="cloud-offline-outline"
            title={online ? "Не удалось загрузить статистику" : "Статистика доступна при подключении к интернету"}>
            <Button title="Повторить" variant="secondary" onPress={refetch} />
          </Empty>
        ) : (
          <>
            <Card>
              <Row style={{ justifyContent: "space-between" }}>
                <Txt variant="title">Вес</Txt>
                <Row gap={spacing.sm}>
                  {last && (
                    <Txt variant="title" color={p.link}>
                      {decimal(last.weightKg)} кг
                    </Txt>
                  )}
                  <Button title="Взвеситься" variant="secondary" icon="add" onPress={() => router.push("/weight")} style={{ minHeight: 40 }} />
                </Row>
              </Row>
              <WeightChart points={points} />
              <Txt variant="caption" secondary>
                Нажмите на точку, чтобы увидеть дату и вес
              </Txt>
            </Card>

            <Card>
              <Txt variant="title">Калории</Txt>
              {calories.data ? <CaloriesChart days={calories.data.days} norm={calories.data.normKcal} /> : <View style={{ height: 180 }} />}
              <Row gap={spacing.lg}>
                <Legend color={p.accent} label="в норме" />
                <Legend color={p.danger} label="больше нормы" />
                <Legend color={p.warning} label="норма" dashed />
              </Row>
            </Card>

            {summary.data && (
              <>
                <Card>
                  <Txt variant="title">В среднем за день</Txt>
                  {summary.data.daysLogged ? (
                    <>
                      <Txt variant="heading">{kcal(summary.data.average.kcal)} ккал</Txt>
                      <Txt secondary>
                        Б {grams(summary.data.average.protein)} г · Ж {grams(summary.data.average.fat)} г · У{" "}
                        {grams(summary.data.average.carbs)} г
                      </Txt>
                      <Txt variant="small" secondary>
                        По {summary.data.daysLogged} {plural(summary.data.daysLogged, "дню", "дням", "дням")} с записями
                      </Txt>
                    </>
                  ) : (
                    <Txt secondary>За период нет записей</Txt>
                  )}
                </Card>
                <Card style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                  <Ionicons name="flame" size={32} color={p.warning} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="title">
                      Серия: {summary.data.streak} {plural(summary.data.streak, "день", "дня", "дней")}
                    </Txt>
                    <Txt variant="small" secondary>
                      Дни подряд, когда вы вели дневник
                    </Txt>
                  </View>
                </Card>
              </>
            )}
          </>
        )}
      </Screen>
    </SafeAreaView>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <Row gap={6}>
      <View style={{ width: 14, height: dashed ? 2 : 10, borderRadius: 3, backgroundColor: color }} />
      <Txt variant="caption" secondary>
        {label}
      </Txt>
    </Row>
  );
}
