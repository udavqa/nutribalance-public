// Легкая вибрация как подтверждение действия. В браузере ее нет — вызов просто ничего не делает.
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export function hapticSuccess() {
  if (Platform.OS === "web") return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

export function hapticTap() {
  if (Platform.OS === "web") return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}
