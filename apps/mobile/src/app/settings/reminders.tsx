// Напоминания (ФТ.08): локальные уведомления, пользователь выбирает время.
import { useEffect, useState } from "react";
import { Platform, Switch, View } from "react-native";
import { Button, Card, Field, IconButton, Notice, Row, Screen, Txt } from "@/components/ui";
import { applyReminders, DEFAULT_REMINDERS, parseTime, type ReminderGroup, type Reminders } from "@/lib/notifications";
import * as repo from "@/local/repo";
import { spacing, usePalette } from "@/theme";

const KEY = "settings.reminders";

export default function RemindersScreen() {
  const [reminders, setReminders] = useState<Reminders>(DEFAULT_REMINDERS);
  const [message, setMessage] = useState<{ tone: "info" | "danger"; text: string } | null>(null);

  useEffect(() => {
    void repo.getKv<Reminders>(KEY).then((saved) => saved && setReminders(saved));
  }, []);

  const update = (key: keyof Reminders, group: ReminderGroup) => setReminders({ ...reminders, [key]: group });

  async function save() {
    for (const [label, group] of [["приема пищи", reminders.meals], ["воды", reminders.water]] as const) {
      if (!group.enabled) continue;
      if (group.times.length === 0) {
        setMessage({ tone: "danger", text: `Добавьте хотя бы одно время для напоминания о ${label}` });
        return;
      }
      const invalid = group.times.find((t) => !parseTime(t));
      if (invalid !== undefined) {
        setMessage({ tone: "danger", text: `Некорректное время «${invalid}» — используйте формат ЧЧ:ММ` });
        return;
      }
      const normalized = group.times.map((t) => {
        const parsed = parseTime(t)!;
        return `${parsed.hour}:${String(parsed.minute).padStart(2, "0")}`;
      });
      if (new Set(normalized).size !== normalized.length) {
        setMessage({ tone: "danger", text: `Уберите повторяющееся время в напоминаниях о ${label}` });
        return;
      }
    }
    try {
      const granted = await applyReminders(reminders);
      if (!granted) {
        setMessage({ tone: "danger", text: "Разрешите уведомления в настройках телефона" });
        return;
      }
      await repo.setKv(KEY, reminders);
      setMessage({ tone: "info", text: "Напоминания сохранены" });
    } catch {
      setMessage({ tone: "danger", text: "Не удалось настроить уведомления. Проверьте разрешения телефона и попробуйте еще раз" });
    }
  }

  return (
    <Screen scroll>
      {Platform.OS === "web" && <Notice text="Напоминания работают только в приложении на телефоне" />}
      <Group
        title="Записать прием пищи"
        group={reminders.meals}
        onChange={(g) => update("meals", g)}
        onError={(text) => setMessage({ tone: "danger", text })}
      />
      <Group title="Выпить воды" group={reminders.water} onChange={(g) => update("water", g)} onError={(text) => setMessage({ tone: "danger", text })} />
      {message && <Notice tone={message.tone} text={message.text} />}
      <Button title="Сохранить" onPress={save} />
    </Screen>
  );
}

function Group(props: { title: string; group: ReminderGroup; onChange: (g: ReminderGroup) => void; onError: (text: string) => void }) {
  const p = usePalette();
  const { group } = props;
  return (
    <Card>
      <Row>
        <Txt variant="title" style={{ flex: 1 }}>
          {props.title}
        </Txt>
        <Switch
          value={group.enabled}
          onValueChange={(enabled) => props.onChange({ ...group, enabled })}
          trackColor={{ true: p.accent }}
          accessibilityLabel={props.title}
        />
      </Row>
      {group.enabled && (
        <>
          {group.times.map((t, i) => (
            <Row key={i} gap={spacing.xs} style={{ alignItems: "center" }}>
              <View style={{ flex: 1 }}>
              <Field
                label={`Время ${i + 1}`}
                value={t}
                keyboardType="numbers-and-punctuation"
                onChangeText={(value) => props.onChange({ ...group, times: group.times.map((x, j) => (j === i ? value : x)) })}
              />
              </View>
              <IconButton
                icon="close-circle-outline"
                label={`Удалить время ${t}`}
                color={p.danger}
                onPress={() => props.onChange({ ...group, times: group.times.filter((_, j) => j !== i) })}
              />
            </Row>
          ))}
          <Button
            title="Добавить время"
            variant="secondary"
            icon="add"
            disabled={group.times.length >= 8}
            onPress={() => {
              if (group.times.length >= 8) {
                props.onError("Можно настроить не больше 8 напоминаний в каждой группе");
                return;
              }
              props.onChange({ ...group, times: [...group.times, "20:00"] });
            }}
          />
        </>
      )}
    </Card>
  );
}
