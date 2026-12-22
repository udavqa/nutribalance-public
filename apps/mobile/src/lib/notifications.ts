// Локальные напоминания (ФТ.08): без сервера push-уведомлений.
import {
  AndroidImportance,
  cancelAllScheduledNotificationsAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  SchedulableTriggerInputTypes,
  setNotificationChannelAsync,
  setNotificationHandler,
} from "expo-notifications";
import { Platform } from "react-native";

export interface ReminderGroup {
  enabled: boolean;
  /** Время в формате ЧЧ:ММ. */
  times: string[];
}

export interface Reminders {
  meals: ReminderGroup;
  water: ReminderGroup;
}

export const DEFAULT_REMINDERS: Reminders = {
  meals: { enabled: false, times: ["09:00", "13:30", "19:00"] },
  water: { enabled: false, times: ["11:00", "15:00", "18:00"] },
};

const CHANNEL = "reminders";

export function parseTime(value: string): { hour: number; minute: number } | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : null;
}

setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === "android") {
    await setNotificationChannelAsync(CHANNEL, {
      name: "Напоминания",
      importance: AndroidImportance.DEFAULT,
    });
  }
  const current = await getPermissionsAsync();
  if (current.granted) return true;
  return (await requestPermissionsAsync()).granted;
}

export async function cancelReminders() {
  if (Platform.OS === "web") return;
  await cancelAllScheduledNotificationsAsync();
}

/** Перепланировать все напоминания; false — пользователь не дал разрешение. */
export async function applyReminders(reminders: Reminders): Promise<boolean> {
  if (Platform.OS === "web") return false;
  await cancelReminders();
  if (!reminders.meals.enabled && !reminders.water.enabled) return true;
  if (!(await ensurePermission())) return false;

  const groups: [ReminderGroup, string, string][] = [
    [reminders.meals, "Время записать прием пищи", "Добавьте, что вы съели, — так норма будет точнее"],
    [reminders.water, "Выпейте воды", "Отметьте стакан воды в NutriBalance"],
  ];
  for (const [group, title, body] of groups) {
    if (!group.enabled) continue;
    for (const t of group.times) {
      const time = parseTime(t);
      if (!time) continue;
      await scheduleNotificationAsync({
        content: { title, body },
        trigger: {
          type: SchedulableTriggerInputTypes.DAILY,
          hour: time.hour,
          minute: time.minute,
          channelId: CHANNEL,
        },
      });
    }
  }
  return true;
}
