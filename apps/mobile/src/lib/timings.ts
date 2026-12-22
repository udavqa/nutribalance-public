import type { BarcodeResponse } from "@/api/types";

// Только длительности в памяти процесса. Текст поиска и сами коды не сохраняются.
export const labels = {
  restore: "Восстановление дневника",
  search: "Поиск по названию",
  database: "Код · база NutriBalance",
  cache: "Код · память телефона",
  open_food_facts: "Код · Open Food Facts",
};

type Metric = keyof typeof labels;
const samples = new Map<Metric, number[]>();
let startup: number | undefined;
let scan: { id: string; start: number; source: BarcodeResponse["from"] | "cache" } | undefined;

export function resetTimings() {
  samples.clear();
  startup = undefined;
  scan = undefined;
}

export function recordTime(key: Metric, start: number) {
  const ms = performance.now() - start;
  if (!Number.isFinite(ms) || ms < 0) return;
  const values = samples.get(key) ?? [];
  samples.set(key, [...values.slice(-9), Math.round(ms)]);
}

export function timingReport() {
  return (Object.keys(labels) as Metric[]).map((key) => ({
    key, label: labels[key], values: samples.get(key) ?? [],
  }));
}

export function startRestore(start: number) {
  startup = start;
}

export function diaryReady() {
  if (startup !== undefined) recordTime("restore", startup);
  startup = undefined;
}

export function trackScan(id: string, start: number, source: BarcodeResponse["from"] | "cache") {
  scan = { id, start, source };
}

export function portionReady(id?: string) {
  if (!scan || scan.id !== id) return;
  recordTime(scan.source, scan.start);
  scan = undefined;
}
