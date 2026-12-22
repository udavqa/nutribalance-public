import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { loginSchema } from "@nutribalance/shared";
import { ApiError } from "@/api/client";
import { Button, Field, Notice, Txt } from "@/components/ui";
import { login } from "@/local/session";
import { spacing, usePalette } from "@/theme";

export default function LoginScreen() {
  const p = usePalette();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Проверьте email и пароль");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await login(parsed.data);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не удалось войти");
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.background }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, justifyContent: "center", padding: spacing.xl, gap: spacing.lg }}>
          <View style={{ alignItems: "center", gap: spacing.sm, marginBottom: spacing.lg }}>
            <View style={[{ width: 72, height: 72, borderRadius: 24, backgroundColor: p.accent, alignItems: "center", justifyContent: "center" }, p.glow]}>
              <Ionicons name="leaf" size={40} color={p.accentText} />
            </View>
            <Txt variant="heading">NutriBalance</Txt>
            <Txt secondary center>
              Дневник питания и подсчет КБЖУ
            </Txt>
          </View>

          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          <Field
            label="Пароль"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            textContentType="password"
            onSubmitEditing={submit}
          />
          {error && <Notice tone="danger" text={error} icon="alert-circle-outline" />}
          <Button title="Войти" onPress={submit} loading={loading} />
          <Button title="Создать аккаунт" variant="ghost" onPress={() => router.push("/register")} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
