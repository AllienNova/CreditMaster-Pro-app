/**
 * Theme-aware colour steps.
 *
 * Pages use raw palette steps (text-emerald-600, bg-blue-50, text-gray-400).
 * Several of those steps fail WCAG AA: emerald-600 on white is 3.76:1, and
 * a bg-*-50 panel stays pale in dark mode while its text turns white. Each
 * step below resolves to a CSS variable instead, so one class name is
 * readable in both themes. An explicit `dark:` class still wins, because it
 * names a different step.
 *
 * `.on-dark` marks a section that is dark in both themes, so muted and tinted
 * steps inside it use their dark values.
 */
import palette from "tailwindcss/colors";

const HUES = [
  "red",
  "orange",
  "amber",
  "yellow",
  "lime",
  "green",
  "emerald",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
  "rose",
] as const;

type Step = 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950;
type Tone = { light: Step; dark: Step };
type ToneTable = Partial<Record<Step, Tone>>;

/** Coloured text: 500 and 600 fail on white, so they take the 700 value. */
const TEXT: ToneTable = {
  500: { light: 700, dark: 300 },
  600: { light: 700, dark: 300 },
  700: { light: 700, dark: 300 },
  800: { light: 800, dark: 200 },
  900: { light: 900, dark: 100 },
};

/** Yellow needs one step more than the other hues to reach 4.5:1. */
const YELLOW_TEXT: ToneTable = {
  ...TEXT,
  500: { light: 800, dark: 300 },
  600: { light: 800, dark: 300 },
  700: { light: 800, dark: 300 },
};

/** Tinted panels and chips. */
const TINT: ToneTable = {
  50: { light: 50, dark: 950 },
  100: { light: 100, dark: 900 },
};

const TINT_BORDER: ToneTable = {
  100: { light: 100, dark: 900 },
  200: { light: 200, dark: 800 },
  300: { light: 300, dark: 700 },
};

/** Fills that carry white text and miss 4.5:1 at step 600. */
const LOW_CONTRAST_FILLS = [
  "orange",
  "amber",
  "green",
  "emerald",
  "teal",
  "cyan",
  "sky",
] as const;
const FILL: ToneTable = {
  600: { light: 700, dark: 700 },
  700: { light: 800, dark: 800 },
};

const NEUTRAL_TEXT = {
  "gray-400": { light: palette.gray[500], dark: palette.slate[400] },
  "slate-500": { light: palette.slate[500], dark: palette.slate[400] },
} as const;

type Palette = Record<string, Record<string, string>>;

function toChannels(hex: string): string {
  const value = parseInt(hex.slice(1), 16);
  return `${(value >> 16) & 255} ${(value >> 8) & 255} ${value & 255}`;
}

const light: Record<string, string> = {};
const dark: Record<string, string> = {};

function defineTone(name: string, lightHex: string, darkHex: string): string {
  light[name] = toChannels(lightHex);
  dark[name] = toChannels(darkHex);
  return `rgb(var(${name}) / <alpha-value>)`;
}

function buildSteps(role: string, hue: string, table: ToneTable) {
  const shades = palette[hue as (typeof HUES)[number]];
  return Object.fromEntries(
    Object.entries(table).map(([step, tone]) => [
      step,
      defineTone(
        `--tone-${role}-${hue}-${step}`,
        shades[tone.light],
        shades[tone.dark],
      ),
    ]),
  );
}

function buildPalette(
  role: string,
  hues: readonly string[],
  tableFor: (hue: string) => ToneTable,
): Palette {
  return Object.fromEntries(
    hues.map((hue) => [hue, buildSteps(role, hue, tableFor(hue))]),
  );
}

export const textTones: Palette = {
  ...buildPalette("text", HUES, (hue) =>
    hue === "yellow" ? YELLOW_TEXT : TEXT,
  ),
  gray: {
    400: defineTone(
      "--tone-text-gray-400",
      NEUTRAL_TEXT["gray-400"].light,
      NEUTRAL_TEXT["gray-400"].dark,
    ),
  },
  slate: {
    500: defineTone(
      "--tone-text-slate-500",
      NEUTRAL_TEXT["slate-500"].light,
      NEUTRAL_TEXT["slate-500"].dark,
    ),
  },
};

export const backgroundTones: Palette = buildPalette("bg", HUES, (hue) =>
  (LOW_CONTRAST_FILLS as readonly string[]).includes(hue)
    ? { ...TINT, ...FILL }
    : TINT,
);

export const borderTones: Palette = buildPalette(
  "border",
  HUES,
  () => TINT_BORDER,
);

export const toneVariables = { light, dark };
