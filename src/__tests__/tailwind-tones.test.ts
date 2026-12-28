import {
  backgroundTones,
  textTones,
  toneVariables,
} from "../../tailwind.tones";

const AA_TEXT = 4.5;
const WHITE = "255 255 255";
const SLATE_800 = "30 41 59";
const SLATE_900 = "15 23 42";

function luminance(channels: string): number {
  const [r, g, b] = channels.split(" ").map((raw) => {
    const value = Number(raw) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const textNames = Object.entries(textTones).flatMap(([hue, steps]) =>
  Object.keys(steps).map((step) => [hue, step] as const),
);
const tintedTextNames = textNames.filter(([hue]) => hue in backgroundTones);
const fillNames = Object.entries(backgroundTones).flatMap(([hue, steps]) =>
  Object.keys(steps)
    .filter((step) => Number(step) >= 600)
    .map((step) => [hue, step] as const),
);

describe("theme-aware colour steps meet WCAG AA", () => {
  it.each(textNames)("text-%s-%s on plain surfaces", (hue, step) => {
    const name = `--tone-text-${hue}-${step}`;
    expect(contrast(toneVariables.light[name], WHITE)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
    for (const surface of [SLATE_800, SLATE_900]) {
      expect(contrast(toneVariables.dark[name], surface)).toBeGreaterThanOrEqual(
        AA_TEXT,
      );
    }
  });

  it.each(tintedTextNames)("text-%s-%s on its own tints", (hue, step) => {
    const name = `--tone-text-${hue}-${step}`;
    for (const tint of [50, 100]) {
      const surface = `--tone-bg-${hue}-${tint}`;
      for (const theme of [toneVariables.light, toneVariables.dark]) {
        expect(contrast(theme[name], theme[surface])).toBeGreaterThanOrEqual(
          AA_TEXT,
        );
      }
    }
  });

  it.each(fillNames)("white text on bg-%s-%s", (hue, step) => {
    const name = `--tone-bg-${hue}-${step}`;
    for (const theme of [toneVariables.light, toneVariables.dark]) {
      expect(contrast(theme[name], WHITE)).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });
});
