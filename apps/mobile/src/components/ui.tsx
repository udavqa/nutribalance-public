// Базовые элементы интерфейса на дизайн-токенах.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type RefreshControlProps,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { font, glowOf, HIT, radius, spacing, usePalette } from "@/theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];

// --- Текст ---

type TextVariant = "caption" | "small" | "body" | "title" | "heading" | "display";

export function Txt(props: {
  children: ReactNode;
  variant?: TextVariant;
  secondary?: boolean;
  bold?: boolean;
  color?: string;
  center?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const p = usePalette();
  const variant = props.variant ?? "body";
  const weight = props.bold || variant === "title" || variant === "heading" || variant === "display" ? "700" : "400";
  return (
    <Text
      numberOfLines={props.numberOfLines}
      maxFontSizeMultiplier={1.6}
      style={[
        {
          fontSize: font[variant],
          fontWeight: weight,
          color: props.color ?? (props.secondary ? p.textSecondary : p.text),
          textAlign: props.center ? "center" : undefined,
        },
        props.style,
      ]}>
      {props.children}
    </Text>
  );
}

// --- Экран ---

export function Screen(props: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: Edge[];
  refreshControl?: React.ReactElement<RefreshControlProps>;
}) {
  const p = usePalette();
  const padded = props.padded ?? true;
  const content = props.scroll ? (
    <ScrollView
      contentContainerStyle={[padded && styles.padded, { gap: spacing.md, paddingBottom: spacing.xxl }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={props.refreshControl}>
      {props.children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1, gap: spacing.md }, padded && styles.padded]}>{props.children}</View>
  );
  return (
    <SafeAreaView edges={props.edges ?? ["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: p.background }}>
      {content}
    </SafeAreaView>
  );
}

export function Card(props: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const p = usePalette();
  const style = [styles.card, p.elevation, { backgroundColor: p.card, borderWidth: 1, borderColor: p.cardBorder }, props.style];
  if (!props.onPress) return <View style={style}>{props.children}</View>;
  return (
    <Pressable onPress={props.onPress} style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}>
      {props.children}
    </Pressable>
  );
}

export function Row(props: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: props.gap ?? spacing.sm }, props.style]}>
      {props.children}
    </View>
  );
}

// --- Кнопки ---

export function Button(props: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  const variant = props.variant ?? "primary";
  const bg = { primary: p.accent, secondary: p.surfaceAlt, danger: "transparent", ghost: "transparent" }[variant];
  const fg = { primary: p.accentText, secondary: p.text, danger: p.danger, ghost: p.link }[variant];
  const disabled = props.disabled || props.loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 },
        variant === "primary" && !disabled && p.glow,
        variant === "danger" && { borderWidth: 1, borderColor: p.danger },
        props.style,
      ]}>
      {props.loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Row gap={spacing.sm}>
          {props.icon && <Ionicons name={props.icon} size={20} color={fg} />}
          <Text style={{ color: fg, fontSize: font.body, fontWeight: "600" }}>{props.title}</Text>
        </Row>
      )}
    </Pressable>
  );
}

export function IconButton(props: {
  icon: IconName;
  onPress: () => void;
  label: string;
  color?: string;
  filled?: boolean;
  size?: number;
}) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.iconButton,
        props.filled && { backgroundColor: props.color ?? p.accent, ...glowOf(props.color ?? p.accent) },
        pressed && { opacity: 0.6 },
      ]}>
      <Ionicons name={props.icon} size={props.size ?? 24} color={props.filled ? p.accentText : (props.color ?? p.accent)} />
    </Pressable>
  );
}

/** Яркий значок: иконка на цветной плашке со свечением (приемы пищи, активность, сводка). */
export function Badge(props: { icon: IconName; color?: string; size?: number; round?: boolean }) {
  const p = usePalette();
  const color = props.color ?? p.accent;
  const size = props.size ?? 44;
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: props.round ? size / 2 : size * 0.3, backgroundColor: color },
        { alignItems: "center", justifyContent: "center" },
        glowOf(color),
      ]}>
      <Ionicons name={props.icon} size={Math.round(size * 0.5)} color={p.accentText} />
    </View>
  );
}

// --- Поля ввода ---

export function Field(
  props: TextInputProps & { label: string; error?: string | null; suffix?: string },
) {
  const p = usePalette();
  const { label, error, suffix, style, ...input } = props;
  return (
    <View style={{ gap: spacing.xs }}>
      <Txt variant="small" secondary>
        {label}
      </Txt>
      <Row style={[styles.input, { backgroundColor: p.surface, borderColor: error ? p.danger : p.border }]}>
        <TextInput
          placeholderTextColor={p.textSecondary}
          maxFontSizeMultiplier={1.6}
          style={[{ flex: 1, fontSize: font.body, color: p.text, minHeight: HIT }, style]}
          {...input}
        />
        {suffix && <Txt secondary>{suffix}</Txt>}
      </Row>
      {error ? (
        <Txt variant="small" color={p.danger}>
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

export function Segmented<T extends string | number>(props: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const p = usePalette();
  return (
    <View style={[styles.segmented, p.elevation, { backgroundColor: p.card, borderWidth: 1, borderColor: p.cardBorder }]}>
      {props.options.map((o) => {
        const active = o.value === props.value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => props.onChange(o.value)}
            style={[styles.segment, active && { backgroundColor: p.accent }]}>
            <Text
              maxFontSizeMultiplier={1.4}
              style={{ fontSize: font.small, fontWeight: "600", color: active ? p.accentText : p.textSecondary }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Быстрый выбор значения, например размера порции. */
export function Chip(props: { label: string; active?: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: props.active }}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: props.active ? p.accent : p.surface, borderColor: props.active ? p.accent : p.border },
        pressed && { opacity: 0.7 },
      ]}>
      <Text maxFontSizeMultiplier={1.4} style={{ fontSize: font.small, fontWeight: "600", color: props.active ? p.accentText : p.text }}>
        {props.label}
      </Text>
    </Pressable>
  );
}

export function ListItem(props: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  right?: ReactNode;
  onPress?: () => void;
  danger?: boolean;
  chevron?: boolean;
}) {
  const p = usePalette();
  return (
    <Pressable
      disabled={!props.onPress}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.listItem,
        p.elevation,
        { backgroundColor: p.card, borderWidth: 1, borderColor: p.cardBorder },
        pressed && { opacity: 0.7 },
      ]}>
      {props.icon && (
        <Badge icon={props.icon} color={props.danger ? p.danger : p.accent} size={36} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt bold color={props.danger ? p.danger : undefined} numberOfLines={2}>
          {props.title}
        </Txt>
        {props.subtitle ? (
          <Txt variant="small" secondary numberOfLines={2}>
            {props.subtitle}
          </Txt>
        ) : null}
      </View>
      {props.right}
      {props.chevron && <Ionicons name="chevron-forward" size={20} color={p.textSecondary} />}
    </Pressable>
  );
}

/** Полоса прогресса; заполнение плавно анимируется при изменении значения. */
export function ProgressBar(props: { value: number; max: number; color: string; height?: number }) {
  const p = usePalette();
  const ratio = props.max > 0 ? Math.min(1, Math.max(0, props.value / props.max)) : 0;
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(ratio, { duration: 600, easing: Easing.out(Easing.cubic) }));
  }, [ratio, progress]);
  const fill = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
      style={{ height: props.height ?? 8, borderRadius: radius.pill, backgroundColor: p.track, overflow: "hidden" }}>
      <Animated.View style={[{ height: "100%", backgroundColor: props.color, borderRadius: radius.pill }, fill]} />
    </View>
  );
}

export function Notice(props: { text: string; tone?: "info" | "warning" | "danger"; icon?: IconName }) {
  const p = usePalette();
  const color = props.tone === "danger" ? p.danger : props.tone === "warning" ? p.warning : p.textSecondary;
  return (
    <Row style={[styles.notice, { borderColor: color }]}>
      <Ionicons name={props.icon ?? "information-circle-outline"} size={20} color={color} />
      <Txt variant="small" style={{ flex: 1 }}>
        {props.text}
      </Txt>
    </Row>
  );
}

/** Иллюстрация пустого состояния: иконка в мягком круге с «конфетти» цветов БЖУ. */
function EmptyArt({ icon }: { icon: IconName }) {
  const p = usePalette();
  const dot = (size: number, color: string, pos: ViewStyle) => (
    <View style={[{ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: color }, pos]} />
  );
  return (
    <View style={{ width: 132, height: 112, alignItems: "center", justifyContent: "center" }}>
      <View
        style={[
          { width: 96, height: 96, borderRadius: 48, backgroundColor: p.card, borderWidth: 1, borderColor: p.cardBorder },
          { alignItems: "center", justifyContent: "center" },
        ]}>
        <View
          style={[
            { width: 60, height: 60, borderRadius: 30, backgroundColor: p.accent },
            { alignItems: "center", justifyContent: "center" },
            glowOf(p.accent),
          ]}>
          <Ionicons name={icon} size={30} color={p.accentText} />
        </View>
      </View>
      {dot(14, p.macro.protein, { top: 6, left: 14 })}
      {dot(10, p.macro.fat, { top: 14, right: 12 })}
      {dot(12, p.macro.carbs, { bottom: 8, right: 22 })}
      {dot(8, p.warning, { bottom: 18, left: 8 })}
    </View>
  );
}

export function Empty(props: { icon: IconName; title: string; text?: string; children?: ReactNode }) {
  return (
    <View style={{ alignItems: "center", padding: spacing.xl, gap: spacing.sm }}>
      <EmptyArt icon={props.icon} />
      <Txt bold center>
        {props.title}
      </Txt>
      {props.text ? (
        <Txt secondary center variant="small">
          {props.text}
        </Txt>
      ) : null}
      {props.children}
    </View>
  );
}

export function Loading() {
  const p = usePalette();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: p.background }}>
      <ActivityIndicator size="large" color={p.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  padded: { padding: spacing.lg },
  card: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  button: {
    minHeight: 50,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  iconButton: { width: HIT, height: HIT, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  segmented: { flexDirection: "row", borderRadius: radius.md, padding: 4, gap: 4 },
  chip: {
    minHeight: 40,
    minWidth: HIT,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  segment: { flex: 1, minHeight: 40, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: 56,
  },
  notice: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, alignItems: "flex-start" },
});
