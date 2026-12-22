import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Provider } from "react-redux";
import { HomeButton } from "@/components/HomeButton";
import { bootstrap } from "@/local/session";
import { getKv } from "@/local/repo";
import { settingsActions, store, useAppDispatch, useAppSelector, type ThemeMode } from "@/store";
import { palettes, useScheme } from "@/theme";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <Provider store={store}>
      <Root />
    </Provider>
  );
}

function Root() {
  const dispatch = useAppDispatch();
  const { status, hasProfile } = useAppSelector((s) => s.auth);
  const scheme = useScheme();
  const p = palettes[scheme];

  useEffect(() => {
    (async () => {
      const mode = await getKv<ThemeMode>("settings.themeMode").catch(() => null);
      if (mode) dispatch(settingsActions.themeModeChanged(mode));
      await bootstrap();
    })().finally(() => SplashScreen.hideAsync());
  }, [dispatch]);

  if (status === "loading") return null;

  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, background: p.background, card: p.background, text: p.text, primary: p.accent, border: p.border },
  };
  const signedIn = status === "signedIn";

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: p.background },
          headerTintColor: p.text,
          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: p.background },
          // Быстрый возврат в дневник с любого вложенного экрана, без нескольких «Назад»
          headerRight: () => <HomeButton />,
        }}>
        <Stack.Protected guard={signedIn && hasProfile}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={signedIn}>
          <Stack.Screen
            name="onboarding"
            options={{ title: "Анкета", headerBackVisible: hasProfile, headerRight: hasProfile ? () => <HomeButton /> : () => null }}
          />
        </Stack.Protected>

        <Stack.Protected guard={signedIn && hasProfile}>
          <Stack.Screen name="meal/[meal]" options={{ title: "" }} />
          <Stack.Screen name="add/index" options={{ title: "Добавить продукт" }} />
          <Stack.Screen name="add/scan" options={{ title: "Сканер штрих-кода" }} />
          <Stack.Screen name="add/portion" options={{ title: "Порция" }} />
          <Stack.Screen name="add/quick" options={{ title: "Быстрое добавление" }} />
          <Stack.Screen name="product/new" options={{ title: "Новый продукт" }} />
          <Stack.Screen name="water" options={{ title: "Вода" }} />
          <Stack.Screen name="activity" options={{ title: "Активность" }} />
          <Stack.Screen name="weight" options={{ title: "Взвешивание", presentation: "modal" }} />
          <Stack.Screen name="settings/norms" options={{ title: "Норма вручную" }} />
          <Stack.Screen name="settings/reminders" options={{ title: "Напоминания" }} />
          <Stack.Screen name="my-products" options={{ title: "Свои продукты" }} />
          <Stack.Screen name="admin" options={{ title: "Модерация" }} />
          <Stack.Screen name="about" options={{ title: "О приложении" }} />
        </Stack.Protected>

        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Screen name="privacy" options={{ title: "Конфиденциальность", headerRight: () => null }} />
      </Stack>
    </ThemeProvider>
  );
}
