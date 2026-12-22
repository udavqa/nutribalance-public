// Графики на react-native-svg: кольцо калорий, вес (линия) и калории по дням (столбцы).
import { useEffect, useState } from "react";
import { Platform, Pressable, View, type LayoutChangeEvent } from "react-native";
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from "react-native-svg";
import type { IsoDate } from "@nutribalance/shared";
import { decimal, kcal, shortDate, weekday } from "@/lib/format";
import { font, HIT, radius, spacing, usePalette } from "@/theme";
import { Txt } from "./ui";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Кольцо калорий: градиент от светлого к цвету состояния, заполнение анимируется при изменении. */
export function CalorieRing(props: { eaten: number; target: number; color: string; size?: number }) {
  const p = usePalette();
  const size = props.size ?? 200;
  const stroke = 18;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = props.target > 0 ? Math.min(1, props.eaten / props.target) : 0;
  const remaining = props.target - props.eaten;

  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(ratio, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [ratio, progress]);
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: c * (1 - progress.get()),
    // При нуле скругленный конец линии дал бы точку — прячем ее
    strokeOpacity: progress.get() > 0.002 ? 1 : 0,
  }));

  // Начало градиента — светлый оттенок; при «почти норме» и превышении — сам цвет состояния
  const start = props.color === p.accent ? p.ringStart : props.color;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Defs>
          <LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={start} />
            <Stop offset="1" stopColor={props.color} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={p.track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="url(#ring)"
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          animatedProps={animatedProps}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Txt variant="display">{kcal(Math.abs(remaining))}</Txt>
      <Txt variant="small" secondary>
        {remaining >= 0 ? "ккал осталось" : "ккал сверх нормы"}
      </Txt>
    </View>
  );
}

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [width, setWidth] = useState(0);
  return [width, (e) => setWidth(e.nativeEvent.layout.width)];
}

/** Шрифт подписей SVG: в браузере по умолчанию был бы serif. */
const SVG_FONT = Platform.OS === "web" ? "system-ui, sans-serif" : undefined;

const PAD = { left: 36, right: 12, top: 12, bottom: 24 };

export function WeightChart(props: { points: { date: IsoDate; weightKg: number }[]; height?: number }) {
  const p = usePalette();
  const [width, onLayout] = useWidth();
  const [selected, setSelected] = useState<number | null>(null);
  const height = props.height ?? 180;
  const pts = props.points;

  // onLayout всегда на одном и том же View: иначе ширина не обновится, когда появятся данные
  if (pts.length === 0) {
    return (
      <View onLayout={onLayout} style={{ height, alignItems: "center", justifyContent: "center" }}>
        <Txt secondary variant="small">
          Нет взвешиваний за период
        </Txt>
      </View>
    );
  }

  const values = pts.map((x) => x.weightKg);
  const min = Math.floor(Math.min(...values) - 0.5);
  const max = Math.ceil(Math.max(...values) + 0.5);
  const innerW = Math.max(1, width - PAD.left - PAD.right);
  const innerH = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (pts.length === 1 ? innerW / 2 : (i / (pts.length - 1)) * innerW);
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min)) * innerH;
  const path = pts.map((pt, i) => `${i ? "L" : "M"}${x(i)},${y(pt.weightKg)}`).join(" ");
  const sel = selected != null ? pts[selected] : null;

  return (
    <View onLayout={onLayout} style={{ height }}>
      {width > 0 && (
        <Svg width={width} height={height}>
          {[min, (min + max) / 2, max].map((v) => (
            <G key={v}>
              <Line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={p.border} strokeDasharray="4 4" />
              <SvgText x={4} y={y(v) + 4} fontSize={font.caption} fontFamily={SVG_FONT} fill={p.textSecondary}>
                {decimal(v, max - min < 4 ? 1 : 0)}
              </SvgText>
            </G>
          ))}
          <Path d={path} stroke={p.accent} strokeWidth={3} fill="none" strokeLinejoin="round" />
          {pts.map((pt, i) => (
            <Circle
              key={pt.date}
              cx={x(i)}
              cy={y(pt.weightKg)}
              r={selected === i ? 7 : 5}
              fill={selected === i ? p.accent : p.background}
              stroke={p.accent}
              strokeWidth={2}
            />
          ))}
          <SvgText x={PAD.left} y={height - 6} fontSize={font.caption} fontFamily={SVG_FONT} fill={p.textSecondary}>
            {shortDate(pts[0]!.date)}
          </SvgText>
          {pts.length > 1 && (
            <SvgText x={width - PAD.right} y={height - 6} fontSize={font.caption} fontFamily={SVG_FONT} fill={p.textSecondary} textAnchor="end">
              {shortDate(pts[pts.length - 1]!.date)}
            </SvgText>
          )}
        </Svg>
      )}
      {/* Прозрачные кнопки поверх точек: область нажатия 44 pt и подписи для экранного диктора */}
      {width > 0 &&
        pts.map((pt, i) => (
          <Pressable
            key={pt.date}
            accessibilityRole="button"
            accessibilityLabel={`${shortDate(pt.date)}: ${decimal(pt.weightKg)} кг`}
            onPress={() => setSelected(selected === i ? null : i)}
            style={{ position: "absolute", left: x(i) - HIT / 2, top: y(pt.weightKg) - HIT / 2, width: HIT, height: HIT }}
          />
        ))}
      {sel && (
        <View
          style={{
            position: "absolute",
            top: 0,
            alignSelf: "center",
            backgroundColor: p.surfaceAlt,
            borderRadius: radius.sm,
            paddingHorizontal: spacing.sm,
            paddingVertical: 4,
          }}>
          <Txt variant="small" bold>
            {shortDate(sel.date)}: {decimal(sel.weightKg)} кг
          </Txt>
        </View>
      )}
    </View>
  );
}

export function CaloriesChart(props: { days: { date: IsoDate; kcal: number }[]; norm: number; height?: number }) {
  const p = usePalette();
  const [width, onLayout] = useWidth();
  const height = props.height ?? 180;
  const days = props.days;
  const max = Math.max(props.norm * 1.2, ...days.map((d) => d.kcal), 1);
  const innerW = Math.max(1, width - PAD.left - PAD.right);
  const innerH = height - PAD.top - PAD.bottom;
  const slot = innerW / Math.max(days.length, 1);
  const barW = Math.max(2, Math.min(28, slot * 0.6));
  const y = (v: number) => PAD.top + (1 - v / max) * innerH;
  const showLabels = days.length <= 7;

  return (
    <View onLayout={onLayout} style={{ height }}>
      {width > 0 && (
        <Svg width={width} height={height}>
          {days.map((d, i) => {
            const over = d.kcal > props.norm;
            const h = (d.kcal / max) * innerH;
            const cx = PAD.left + slot * i + slot / 2;
            return (
              <G key={d.date}>
                <Rect
                  x={cx - barW / 2}
                  y={PAD.top + innerH - h}
                  width={barW}
                  height={Math.max(h, d.kcal > 0 ? 2 : 0)}
                  rx={Math.min(6, barW / 2)}
                  fill={d.kcal === 0 ? p.track : over ? p.danger : p.accent}
                />
                {showLabels && (
                  <SvgText x={cx} y={height - 6} fontSize={font.caption} fontFamily={SVG_FONT} fill={p.textSecondary} textAnchor="middle">
                    {weekday(d.date)}
                  </SvgText>
                )}
              </G>
            );
          })}
          <Line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={y(props.norm)}
            y2={y(props.norm)}
            stroke={p.warning}
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
          <SvgText x={4} y={y(props.norm) + 4} fontSize={font.caption} fontFamily={SVG_FONT} fill={p.textSecondary}>
            {kcal(props.norm)}
          </SvgText>
          {!showLabels && days.length > 0 && (
            <>
              <SvgText x={PAD.left} y={height - 6} fontSize={font.caption} fontFamily={SVG_FONT} fill={p.textSecondary}>
                {shortDate(days[0]!.date)}
              </SvgText>
              <SvgText x={width - PAD.right} y={height - 6} fontSize={font.caption} fontFamily={SVG_FONT} fill={p.textSecondary} textAnchor="end">
                {shortDate(days[days.length - 1]!.date)}
              </SvgText>
            </>
          )}
        </Svg>
      )}
    </View>
  );
}
