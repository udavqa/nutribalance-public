import { expect, it } from "vitest";
import { palettes } from "./tokens";

function luminance(hex: string) {
  const values = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
}

it.each(["light", "dark"] as const)("контраст текста в теме %s составляет не менее 4,5 к 1", (mode) => {
  const p = palettes[mode];
  function check(fg: string, bg: string) {
    const [a, b] = [luminance(fg), luminance(bg)];
    expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), fg + " / " + bg).toBeGreaterThanOrEqual(4.5);
  }
  for (const fg of [p.text, p.textSecondary, p.link, p.warningText, p.danger]) {
    for (const bg of [p.background, p.surface, p.surfaceAlt, p.card]) check(fg, bg);
  }
  check(p.accentText, p.accent);
});
