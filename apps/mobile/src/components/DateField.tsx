// Выбор даты системным календарем; в веб-версии (только для разработки) — ввод ДД.ММ.ГГГГ.
import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import type { IsoDate } from "@nutribalance/shared";
import { longDate, parseRuDate, toRuDate } from "@/lib/format";
import { font, HIT, radius, spacing, usePalette } from "@/theme";
import { Field, Row, Txt } from "./ui";

const toDate = (iso: IsoDate) => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
const fromDate = (d: Date): IsoDate =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function DateField(props: {
  label: string;
  value: IsoDate | null;
  onChange: (value: IsoDate) => void;
  /** Начальная дата в календаре, если значение не выбрано. */
  initial: IsoDate;
  min?: IsoDate;
  max?: IsoDate;
  error?: string | null;
}) {
  const p = usePalette();
  const [draft, setDraft] = useState<{ value: IsoDate | null; text: string } | null>(null);

  if (Platform.OS === "web") {
    // Неполный ввод относится только к той дате, с которой начато редактирование.
    const text = draft?.value === props.value ? draft.text : props.value ? toRuDate(props.value) : "";
    return (
      <Field
        label={`${props.label} (ДД.ММ.ГГГГ)`}
        value={text}
        onChangeText={(v) => {
          const iso = parseRuDate(v);
          setDraft({ value: iso ?? props.value, text: v });
          if (iso) props.onChange(iso);
        }}
        placeholder={toRuDate(props.initial)}
        error={props.error}
      />
    );
  }

  const current = toDate(props.value ?? props.initial);
  const limits = {
    minimumDate: props.min ? toDate(props.min) : undefined,
    maximumDate: props.max ? toDate(props.max) : undefined,
  };

  if (Platform.OS === "ios") {
    return (
      <View style={{ gap: spacing.xs }}>
        <Txt variant="small" secondary>
          {props.label}
        </Txt>
        <Row>
          <DateTimePicker
            value={current}
            mode="date"
            display="compact"
            locale="ru-RU"
            {...limits}
            onValueChange={(_, d) => props.onChange(fromDate(d))}
          />
        </Row>
        {props.error ? (
          <Txt variant="small" color={p.danger}>
            {props.error}
          </Txt>
        ) : null}
      </View>
    );
  }

  // Android: календарь открывается отдельным окном
  return (
    <View style={{ gap: spacing.xs }}>
      <Txt variant="small" secondary>
        {props.label}
      </Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${props.label}: ${props.value ? longDate(props.value) : "не выбрана"}`}
        onPress={() =>
          DateTimePickerAndroid.open({
            value: current,
            mode: "date",
            ...limits,
            // Срабатывает только при подтверждении выбора; отмена вызывает onDismiss
            onValueChange: (_, d) => props.onChange(fromDate(d)),
          })
        }
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: HIT,
          borderWidth: 1,
          borderRadius: radius.md,
          paddingHorizontal: spacing.md,
          backgroundColor: p.surface,
          borderColor: props.error ? p.danger : p.border,
        }}>
        <Txt style={{ flex: 1, fontSize: font.body }} secondary={!props.value}>
          {props.value ? longDate(props.value) : "Выберите дату"}
        </Txt>
        <Ionicons name="calendar-outline" size={20} color={p.accent} />
      </Pressable>
      {props.error ? (
        <Txt variant="small" color={p.danger}>
          {props.error}
        </Txt>
      ) : null}
    </View>
  );
}
