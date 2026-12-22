// Блоки главного экрана: БЖУ, приемы пищи, вода, активность, состояние синхронизации.
import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";
import { MEAL_LABELS, type MealType, type NutrientKind, type ProgressStatus } from "@nutribalance/shared";
import { grams, kcal, plural } from "@/lib/format";
import type { LocalDay } from "@/local/summary";
import { useAppSelector } from "@/store";
import { spacing, statusColor, usePalette } from "@/theme";
import { Badge, Card, IconButton, ProgressBar, Row, Txt, type IconName } from "./ui";

const MACROS: { key: Exclude<NutrientKind, "kcal">; label: string }[] = [
  { key: "protein", label: "Белки" },
  { key: "fat", label: "Жиры" },
  { key: "carbs", label: "Углеводы" },
];

const STATUS_HINT: Record<ProgressStatus, { text: string; icon: IconName } | null> = {
  neutral: null,
  ok: { text: "в норме", icon: "checkmark-circle" },
  warning: { text: "почти норма", icon: "alert-circle" },
  over: { text: "превышение", icon: "close-circle" },
};

/**
 * Шкалы БЖУ: у каждого нутриента свой цвет, состояние показывают значок и подпись.
 * При превышении полоса становится красной, чтобы его было видно сразу.
 */
export function MacroBars({ day }: { day: LocalDay }) {
  const p = usePalette();
  return (
    <Row gap={spacing.md} style={{ alignItems: "flex-start" }}>
      {MACROS.map((m) => {
        const eaten = day.eaten[m.key];
        const target = day.norms[m.key];
        const status = day.status[m.key];
        const hint = eaten > 0 ? STATUS_HINT[status] : null;
        return (
          <View
            key={m.key}
            style={{ flex: 1, gap: 4 }}
            accessibilityLabel={`${m.label}: ${grams(eaten)} из ${grams(target)} г${hint ? `, ${hint.text}` : ""}`}>
            <Row gap={6}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.macro[m.key] }} />
              <Txt variant="small" secondary>
                {m.label}
              </Txt>
            </Row>
            <ProgressBar value={eaten} max={target} color={status === "over" ? p.danger : p.macro[m.key]} />
            <Txt variant="small" bold>
              {grams(eaten)} / {grams(target)} г
            </Txt>
            {hint && (
              <Row gap={4}>
                <Ionicons name={hint.icon} size={14} color={statusColor(p, status)} />
                <Txt variant="caption" color={status === "ok" ? p.link : status === "warning" ? p.warningText : p.danger}>
                  {hint.text}
                </Txt>
              </Row>
            )}
          </View>
        );
      })}
    </Row>
  );
}

const MEAL_ICONS: Record<MealType, IconName> = {
  breakfast: "cafe",
  lunch: "restaurant",
  dinner: "moon",
  snack: "nutrition",
};

export function MealCard(props: {
  meal: MealType;
  kcal: number;
  count: number;
  onOpen: () => void;
  onAdd: () => void;
}) {
  return (
    <Card onPress={props.onOpen}>
      <Row gap={spacing.md}>
        <Badge icon={MEAL_ICONS[props.meal]} />
        <View style={{ flex: 1 }}>
          <Txt variant="title">{MEAL_LABELS[props.meal]}</Txt>
          <Txt variant="small" secondary>
            {props.count
              ? `${kcal(props.kcal)} ккал · ${props.count} ${plural(props.count, "продукт", "продукта", "продуктов")}`
              : "Нажмите +, чтобы добавить"}
          </Txt>
        </View>
        <IconButton icon="add" label={`Добавить в ${MEAL_LABELS[props.meal].toLowerCase()}`} filled onPress={props.onAdd} />
      </Row>
    </Card>
  );
}

export function WaterCard(props: { waterMl: number; targetMl: number; glassMl: number; onAdd: () => void; onOpen: () => void }) {
  const p = usePalette();
  const glasses = Math.max(1, Math.round(props.targetMl / props.glassMl));
  const filled = Math.min(glasses, Math.floor(props.waterMl / props.glassMl));
  return (
    <Card onPress={props.onOpen}>
      <Row>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="title">Вода</Txt>
          <Txt variant="small" secondary>
            Выпито {props.waterMl} из {props.targetMl} мл
          </Txt>
        </View>
        <IconButton icon="water" label={`Добавить стакан ${props.glassMl} мл`} filled color={p.water} onPress={props.onAdd} />
      </Row>
      <Row style={{ flexWrap: "wrap" }} gap={6}>
        {Array.from({ length: Math.min(glasses, 16) }, (_, i) => (
          <Ionicons key={i} name={i < filled ? "water" : "water-outline"} size={20} color={p.water} />
        ))}
      </Row>
      <ProgressBar value={props.waterMl} max={props.targetMl} color={p.water} />
    </Card>
  );
}

export function ActivityCard(props: { burnedKcal: number; count: number; onOpen: () => void }) {
  const p = usePalette();
  return (
    <Card onPress={props.onOpen}>
      <Row gap={spacing.md}>
        <Badge icon="barbell" color={p.warning} />
        <View style={{ flex: 1 }}>
          <Txt variant="title">Активность</Txt>
          <Txt variant="small" secondary>
            {props.count ? `Сожжено ${kcal(props.burnedKcal)} ккал` : "Добавьте тренировку"}
          </Txt>
        </View>
        <Ionicons name="chevron-forward" size={20} color={p.textSecondary} />
      </Row>
    </Card>
  );
}

/** Индикатор «Не синхронизировано» (ТЗ, п. 4.7). */
export function SyncBadge() {
  const p = usePalette();
  const { online, pending, syncing } = useAppSelector((s) => s.sync);
  if (online && !pending) return null;
  const text = !online ? "Нет сети — изменения сохранятся на устройстве" : syncing ? "Синхронизация…" : "Не синхронизировано";
  return (
    <Row style={{ backgroundColor: p.surfaceAlt, borderRadius: 999, paddingHorizontal: spacing.md, paddingVertical: 6, alignSelf: "flex-start" }}>
      <Ionicons name={online ? "sync-outline" : "cloud-offline-outline"} size={16} color={p.warning} />
      <Txt variant="small">
        {text}
        {pending ? ` (${pending})` : ""}
      </Txt>
    </Row>
  );
}
