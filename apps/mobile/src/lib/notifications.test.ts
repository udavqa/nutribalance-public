import { beforeEach, expect, it, vi } from "vitest";
import { applyReminders, parseTime } from "./notifications";

const mocks = vi.hoisted(() => ({ schedule: vi.fn(), cancel: vi.fn(), permission: vi.fn(), channel: vi.fn() }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-notifications", () => ({
  setNotificationHandler: vi.fn(), setNotificationChannelAsync: mocks.channel,
  getPermissionsAsync: async () => ({ granted: false }), requestPermissionsAsync: mocks.permission,
  cancelAllScheduledNotificationsAsync: mocks.cancel, scheduleNotificationAsync: mocks.schedule,
  AndroidImportance: { DEFAULT: 5 }, SchedulableTriggerInputTypes: { DAILY: "daily" },
}));
const meals = { enabled: true, times: ["08:15"] };
const water = { enabled: true, times: ["12:30"] };
beforeEach(() => { vi.clearAllMocks(); });

it("выставляет два ежедневных напоминания, после отключения снимает оба", async () => {
  mocks.permission.mockResolvedValue({ granted: true });
  expect(await applyReminders({ meals, water })).toBe(true);
  expect(mocks.channel).toHaveBeenCalledWith("reminders", { name: "Напоминания", importance: 5 });
  expect(mocks.schedule.mock.calls.map(([item]) => item.trigger)).toEqual([
    { type: "daily", hour: 8, minute: 15, channelId: "reminders" },
    { type: "daily", hour: 12, minute: 30, channelId: "reminders" },
  ]);
  const off = { enabled: false, times: [] };
  expect(await applyReminders({ meals: off, water: off })).toBe(true);
  expect(mocks.cancel).toHaveBeenCalledTimes(2);
  expect(mocks.schedule).toHaveBeenCalledTimes(2);
});

it("не планирует уведомления, если в доступе отказано", async () => {
  mocks.permission.mockResolvedValue({ granted: false });
  expect(await applyReminders({ meals, water })).toBe(false);
  expect(mocks.schedule).not.toHaveBeenCalled();
});

it("проверяет границы времени", () => {
  expect(parseTime("00:00")).toEqual({ hour: 0, minute: 0 });
  expect(parseTime("23:59")).toEqual({ hour: 23, minute: 59 });
  expect(parseTime("24:00")).toBeNull();
  expect(parseTime("12:60")).toBeNull();
});
