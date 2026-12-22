// Форматирование для экрана: округление только при показе (ТЗ, правила расчетов).
import { addDays, roundKcal, roundMacro, type IsoDate } from "@nutribalance/shared";

const MONTHS = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const MONTHS_FULL = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];
const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

const parts = (date: IsoDate) => date.split("-").map(Number) as [number, number, number];

export function kcal(value: number): string {
  return String(roundKcal(value));
}

/** БЖУ до 0,1 г, с запятой. */
export function grams(value: number): string {
  return String(roundMacro(value)).replace(".", ",");
}

export function decimal(value: number, digits = 1): string {
  return value.toFixed(digits).replace(".", ",");
}

export function weekday(date: IsoDate): string {
  const [y, m, d] = parts(date);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
}

/** «Сегодня», «Вчера» или «пт, 23 окт». */
export function dayLabel(date: IsoDate, today: IsoDate): string {
  if (date === today) return "Сегодня";
  if (date === addDays(today, -1)) return "Вчера";
  const [, m, d] = parts(date);
  return `${weekday(date)}, ${d} ${MONTHS[m - 1]}`;
}

/** «23 октября 2026». */
export function longDate(date: IsoDate): string {
  const [y, m, d] = parts(date);
  return `${d} ${MONTHS_FULL[m - 1]} ${y}`;
}

export function shortDate(date: IsoDate): string {
  const [, m, d] = parts(date);
  return `${d} ${MONTHS[m - 1]}`;
}

/** ДД.ММ.ГГГГ → ГГГГ-ММ-ДД (или null). */
export function parseRuDate(value: string): IsoDate | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value.trim());
  if (!m) return null;
  return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
}

export function toRuDate(date: IsoDate): string {
  const [y, m, d] = parts(date);
  return `${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.${y}`;
}

/** Число из поля ввода: допускает запятую. */
export function parseNumber(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
