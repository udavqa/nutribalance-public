import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";
import { registerSchema } from "@nutribalance/shared";
import { ApiError } from "@/api/client";
import { Button, Field, Notice, Row, Screen, Txt } from "@/components/ui";
import { register } from "@/local/session";
import { HIT, spacing, usePalette } from "@/theme";

const consentLabel = "Я принимаю политику конфиденциальности и даю согласие на обработку персональных данных, включая рост и вес";

export default function RegisterScreen() {
  const p = usePalette();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  async function submit() {
    const parsed = registerSchema.safeParse({ email, password, consent });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      await register({ email: parsed.data.email, password: parsed.data.password, consent: parsed.data.consent });
    } catch (e) {
      setErrors({ form: e instanceof ApiError ? e.message : "Не удалось зарегистрироваться" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen scroll>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        error={errors.email}
      />
      <Field
        label="Пароль (не менее 8 символов)"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        error={errors.password}
      />
      <Link href="/privacy" asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Политика конфиденциальности"
          style={({ pressed }) => ({ minHeight: HIT, justifyContent: "center", opacity: pressed ? 0.65 : 1 })}>
          <Row gap={spacing.md}>
            <Ionicons name="shield-checkmark-outline" size={26} color={p.text} />
            <Txt bold style={{ flex: 1, textDecorationLine: "underline" }}>Политика конфиденциальности</Txt>
            <Ionicons name="chevron-forward" size={18} color={p.textSecondary} />
          </Row>
        </Pressable>
      </Link>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={consentLabel}
        aria-checked={consent}
        accessibilityState={{ checked: consent, disabled: loading }}
        disabled={loading}
        onPress={() => {
          setConsent(!consent);
          if (errors.consent) {
            const next = { ...errors };
            delete next.consent;
            setErrors(next);
          }
        }}
        style={{ paddingVertical: spacing.sm }}>
        <Row style={{ alignItems: "flex-start" }} gap={spacing.md}>
          <Ionicons name={consent ? "checkbox" : "square-outline"} size={26} color={errors.consent ? p.danger : p.accent} />
          <Txt variant="small" style={{ flex: 1 }}>
            {consentLabel}
          </Txt>
        </Row>
      </Pressable>
      {errors.consent && <Txt variant="small" color={p.danger}>{errors.consent}</Txt>}
      {errors.form && <Notice tone="danger" text={errors.form} icon="alert-circle-outline" />}
      <Button title="Зарегистрироваться" onPress={submit} loading={loading} />
      <Txt variant="small" secondary center>
        Расчеты носят информационный характер и не являются медицинской рекомендацией
      </Txt>
    </Screen>
  );
}
