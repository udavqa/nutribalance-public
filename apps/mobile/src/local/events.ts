// Уведомление экранов об изменении локальных данных.
import { useSyncExternalStore } from "react";

let version = 0;
const listeners = new Set<() => void>();

export function notifyLocalChange() {
  version += 1;
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Номер версии локальных данных: меняется после каждой записи или синхронизации. */
export function useLocalVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}
