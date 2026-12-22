// Профиль и настройки (ФТ.01): параметры, нормы, тема, напоминания, модерация, выход и удаление аккаунта.
import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { bmi, toIsoDate } from "@nutribalance/shared";
import { Button, Card, ListItem, Notice, Row, Screen, Segmented, Txt } from "@/components/ui";
import { confirmAction } from "@/lib/confirm";
import { decimal, grams, kcal, longDate } from "@/lib/format";
import { useCachedProfile, useLocalQuery } from "@/local/hooks";
import * as repo from "@/local/repo";
import { deleteAccount, logout } from "@/local/session";
import { normsFor } from "@/local/summary";
import { settingsActions, useAppDispatch, useAppSelector, type ThemeMode } from "@/store";
import { radius, spacing, usePalette } from "@/theme";

const GOAL_LABEL = { lose: "Похудение", maintain: "Поддержание", gain: "Набор массы" } as const;

export default function ProfileScreen() {
  const p = usePalette();
  const dispatch = useAppDispatch();
  const themeMode = useAppSelector((s) => s.settings.themeMode);
  const cached = useCachedProfile().data;
  const { data: weight } = useLocalQuery(() => repo.latestWeight(), []);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const profile = cached?.profile;
  const user = cached?.user;
  if (!profile || !user) return <Screen>{null}</Screen>;

  const weightKg = weight ?? profile.weightKg;
  const norms = normsFor(profile, weightKg, toIsoDate(new Date()));

  function setTheme(mode: ThemeMode) {
    dispatch(settingsActions.themeModeChanged(mode));
    void repo.setKv("settings.themeMode", mode);
  }

  function confirmLogout() {
    confirmAction({
      title: "Выйти из аккаунта?",
      message: "Если есть неотправленные записи, сначала синхронизируем их. Если отправить их не получится, вы останетесь в аккаунте.",
      confirmText: "Выйти",
      onConfirm: async () => {
        setLogoutError(null);
        setLeaving(true);
        try {
          await logout();
        } catch (e) {
          setLogoutError(e instanceof Error ? e.message : "Не удалось выйти из аккаунта. Попробуйте ещё раз.");
        } finally {
          setLeaving(false);
        }
      },
    });
  }

  function confirmDelete() {
    confirmAction({
      title: "Удалить аккаунт?",
      message: "Все ваши данные — дневник, вес, личные продукты — будут удалены без возможности восстановления.",
      confirmText: "Удалить",
      onConfirm: async () => {
        setBusy(true);
        try {
          await deleteAccount();
        } catch (e) {
          setBusy(false);
          Alert.alert("Не удалось удалить аккаунт", e instanceof Error ? e.message : "Проверьте подключение к интернету");
        }
      },
    });
  }

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: p.background }}>
      <Screen scroll edges={[]}>
        <View style={{ alignItems: "center", gap: spacing.xs, paddingVertical: spacing.md }}>
          <View style={[{ width: 80, height: 80, borderRadius: 40, backgroundColor: p.accent, alignItems: "center", justifyContent: "center" }, p.glow]}>
            <Txt variant="heading" color={p.accentText}>
              {user.email[0]?.toUpperCase()}
            </Txt>
          </View>
          <Txt secondary>{user.email}</Txt>
        </View>

        <Row gap={spacing.sm}>
          <Tile label="Рост, см" value={String(profile.heightCm)} />
          <Tile label="Вес, кг" value={decimal(weightKg)} />
          <Tile label="Цель, кг" value={profile.goal === "maintain" ? "—" : decimal(profile.targetWeightKg)} />
          <Tile label="ИМТ" value={decimal(bmi(weightKg, profile.heightCm))} />
        </Row>

        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt variant="small" secondary>
              Норма на день{norms.isManual ? " (задана вручную)" : ""}
            </Txt>
            <Txt variant="small" secondary>
              {GOAL_LABEL[profile.goal]}
            </Txt>
          </Row>
          <Txt variant="heading">{kcal(norms.kcal)} ккал</Txt>
          <Txt>
            Б {grams(norms.protein)} г · Ж {grams(norms.fat)} г · У {grams(norms.carbs)} г · вода {norms.waterMl} мл
          </Txt>
          {profile.goalForecastDate && (
            <Txt variant="small" secondary>
              Цель будет достигнута примерно к {longDate(profile.goalForecastDate)}
            </Txt>
          )}
        </Card>

        <ListItem icon="create-outline" title="Изменить анкету" subtitle="Рост, вес, цель, активность" chevron onPress={() => router.push("/onboarding")} />
        <ListItem icon="calculator-outline" title="Норма вручную" subtitle="Свои калории, БЖУ, вода, тренировки" chevron onPress={() => router.push("/settings/norms")} />
        <ListItem icon="fast-food-outline" title="Свои продукты" chevron onPress={() => router.push("/my-products")} />
        <ListItem icon="notifications-outline" title="Напоминания" chevron onPress={() => router.push("/settings/reminders")} />
        {user.role === "admin" && (
          <ListItem icon="shield-checkmark-outline" title="Модерация продуктов" chevron onPress={() => router.push("/admin")} />
        )}

        <Txt bold>Тема</Txt>
        <Segmented
          value={themeMode}
          onChange={setTheme}
          options={[
            { value: "system", label: "Как в системе" },
            { value: "light", label: "Светлая" },
            { value: "dark", label: "Темная" },
          ]}
        />

        <ListItem icon="information-circle-outline" title="О приложении" chevron onPress={() => router.push("/about")} />
        {logoutError && <Notice tone="warning" icon="warning-outline" text={logoutError} />}
        <Button title="Выйти из аккаунта" variant="secondary" icon="log-out-outline" onPress={confirmLogout} loading={leaving} disabled={busy} />
        <Button title="Удалить аккаунт" variant="danger" onPress={confirmDelete} loading={busy} disabled={leaving} />
      </Screen>
    </SafeAreaView>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  const p = usePalette();
  return (
    <View style={[{ flex: 1, backgroundColor: p.surface, borderRadius: radius.md, padding: spacing.sm, alignItems: "center" }, p.elevation]}>
      <Txt variant="title" color={p.link}>
        {value}
      </Txt>
      <Txt variant="caption" secondary center>
        {label}
      </Txt>
    </View>
  );
}
