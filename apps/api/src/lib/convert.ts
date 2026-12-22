// Преобразования между типами БД (Decimal, DATE) и JSON API.

type DecimalLike = { toNumber(): number };

export function num(value: DecimalLike | number): number;
export function num(value: DecimalLike | number | null | undefined): number | null;
export function num(value: DecimalLike | number | null | undefined): number | null {
  if (value == null) return null;
  return typeof value === "number" ? value : value.toNumber();
}

/** Колонка DATE приходит как полночь UTC. */
export function toIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function fromIsoDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}
