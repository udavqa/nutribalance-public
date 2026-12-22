import { Stack } from "expo-router";
import { usePalette } from "@/theme";

export default function AuthLayout() {
  const p = usePalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: p.background },
        headerTintColor: p.text,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: p.background },
      }}>
      <Stack.Screen name="index" options={{ headerShown: false, title: "Вход" }} />
      <Stack.Screen name="register" options={{ title: "Регистрация" }} />
    </Stack>
  );
}
