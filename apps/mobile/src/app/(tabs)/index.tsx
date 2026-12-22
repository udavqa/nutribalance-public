// Главный экран — дневник на выбранную дату (ФТ.02).
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { addDays, MEAL_TYPES, type MealType } from "@nutribalance/shared";
import { CalorieRing } from "@/components/charts";
import { ActivityCard, MacroBars, MealCard, SyncBadge, WaterCard } from "@/components/diary";
import { Badge, Card, IconButton, Loading, Row, Screen, Txt, type IconName } from "@/components/ui";
import { diaryReady } from "@/lib/timings";
import { dayLabel, kcal } from "@/lib/format";
import { addWater } from "@/local/actions";
import { useDay, useToday } from "@/local/hooks";
import { requestSync } from "@/local/sync";
import { useAppSelector } from "@/store";
import { radius, spacing, statusColor, usePalette } from "@/theme";

export default function DiaryScreen() {
  const p = usePalette();
  const today = useToday();
  const [date, setDate] = useState(today);
  const { day, loading } = useDay(date);
  const syncing = useAppSelector((s) => s.sync.syncing);

  if (loading || !day) return <Loading />;

  const openMeal = (meal: MealType) => router.push({ pathname: "/meal/[meal]", params: { meal, date } });
  const addToMeal = (meal: MealType) => router.push({ pathname: "/add", params: { meal, date } });
  const glass = day.glassMl;

  return (
    <SafeAreaView onLayout={diaryReady} edges={["top"]} style={{ flex: 1, backgroundColor: p.background }}>
      <Screen
        scroll
        edges={[]}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={() => void requestSync({ full: true, dates: [date] })} tintColor={p.accent} />
        }>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt variant="heading">NutriBalance</Txt>
          {day.streak > 0 && (
            <View
              accessibilityLabel={`Серия: ${day.streak} дн. подряд с записями`}
              style={[
                { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: p.surface },
                { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
                p.elevation,
              ]}>
              <Ionicons name="flame" size={18} color={p.warning} />
              <Txt bold>{day.streak}</Txt>
            </View>
          )}
        </Row>
        <SyncBadge />

        <Row style={{ justifyContent: "center" }} gap={spacing.lg}>
          <IconButton icon="chevron-back" label="Предыдущий день" onPress={() => setDate(addDays(date, -1))} />
          <Txt variant="title" style={{ minWidth: 130, textAlign: "center" }}>
            {dayLabel(date, today)}
          </Txt>
          <IconButton
            icon="chevron-forward"
            label="Следующий день"
            color={date >= today ? p.border : undefined}
            onPress={() => date < today && setDate(addDays(date, 1))}
          />
        </Row>

        {/* Сводка дня: выделенный блок с кольцом калорий и итогами */}
        <Card style={{ alignItems: "center", gap: spacing.lg }}>
          <CalorieRing eaten={day.eaten.kcal} target={day.targetKcal} color={statusColor(p, day.status.kcal)} />
          <Row gap={spacing.sm} style={{ alignSelf: "stretch" }}>
            <Stat icon="restaurant" color={p.accent} label="Съедено" value={kcal(day.eaten.kcal)} />
            <Stat icon="flame" color={p.warning} label="Сожжено" value={kcal(day.burnedKcal)} />
            <Stat icon="flag" color={p.water} label="Норма" value={kcal(day.targetKcal)} />
          </Row>
        </Card>
        <Card>
          <MacroBars day={day} />
        </Card>

        {MEAL_TYPES.map((meal) => (
          <MealCard
            key={meal}
            meal={meal}
            kcal={day.meals[meal].kcal}
            count={day.meals[meal].entries.length}
            onOpen={() => openMeal(meal)}
            onAdd={() => addToMeal(meal)}
          />
        ))}

        <WaterCard
          waterMl={day.waterMl}
          targetMl={day.waterTargetMl}
          glassMl={glass}
          onAdd={() => void addWater(date, glass)}
          onOpen={() => router.push({ pathname: "/water", params: { date } })}
        />
        <ActivityCard
          burnedKcal={day.burnedKcal}
          count={day.activityCount}
          onOpen={() => router.push({ pathname: "/activity", params: { date } })}
        />
      </Screen>
    </SafeAreaView>
  );
}

function Stat({ icon, color, label, value }: { icon: IconName; color: string; label: string; value: string }) {
  const p = usePalette();
  return (
    <View
      accessibilityLabel={`${label}: ${value} ккал`}
      style={{ flex: 1, alignItems: "center", gap: 4, backgroundColor: p.surface, borderRadius: radius.md, paddingVertical: spacing.md }}>
      <Badge icon={icon} color={color} size={34} round />
      <Txt variant="title">{value}</Txt>
      <Txt variant="caption" secondary>
        {label}
      </Txt>
    </View>
  );
}
