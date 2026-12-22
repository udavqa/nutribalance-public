import { Alert, Platform } from "react-native";

/** Подтверждение необратимого действия. В браузере Alert из React Native не показывается — там window.confirm. */
export function confirmAction(opts: { title: string; message?: string; confirmText: string; onConfirm: () => void }) {
  if (Platform.OS === "web") {
    if (globalThis.confirm?.(opts.message ? `${opts.title}\n\n${opts.message}` : opts.title)) opts.onConfirm();
    return;
  }
  Alert.alert(opts.title, opts.message, [
    { text: "Отмена", style: "cancel" },
    { text: opts.confirmText, style: "destructive", onPress: opts.onConfirm },
  ]);
}
