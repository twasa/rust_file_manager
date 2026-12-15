import type {
  AccentColor,
  AccentPresetId,
  ColorPresetId,
  ThemeMode,
} from "../types";

export const PALETTE_SHADES = [
  50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950,
] as const;

export type PaletteShade = (typeof PALETTE_SHADES)[number];
export type PaletteScale = Record<PaletteShade, string>;

export interface ColorPresetDefinition {
  id: ColorPresetId;
  dark: PaletteScale;
  light: PaletteScale;
}

export interface AccentPresetDefinition {
  id: AccentPresetId;
  hex: string;
  scale: PaletteScale;
}

export const DEFAULT_THEME_MODE: ThemeMode = "dark";
export const DEFAULT_COLOR_PRESET: ColorPresetId = "slate";
export const DEFAULT_ACCENT_COLOR: AccentPresetId = "blue";

export const COLOR_PRESETS: readonly ColorPresetDefinition[] = [
  {
    id: "slate",
    dark: {
      50: "248 250 252",
      100: "241 245 249",
      200: "226 232 240",
      300: "203 213 225",
      400: "148 163 184",
      500: "100 116 139",
      600: "71 85 105",
      700: "51 65 85",
      800: "30 41 59",
      900: "15 23 42",
      950: "2 6 23",
    },
    light: {
      50: "2 6 23",
      100: "15 23 42",
      200: "30 41 59",
      300: "51 65 85",
      400: "71 85 105",
      500: "100 116 139",
      600: "148 163 184",
      700: "203 213 225",
      800: "226 232 240",
      900: "241 245 249",
      950: "255 255 255",
    },
  },
  {
    id: "neutral",
    dark: {
      50: "250 250 250",
      100: "244 244 245",
      200: "228 228 231",
      300: "212 212 216",
      400: "161 161 170",
      500: "113 113 122",
      600: "82 82 91",
      700: "63 63 70",
      800: "39 39 42",
      900: "24 24 27",
      950: "9 9 11",
    },
    light: {
      50: "9 9 11",
      100: "24 24 27",
      200: "39 39 42",
      300: "63 63 70",
      400: "82 82 91",
      500: "113 113 122",
      600: "161 161 170",
      700: "212 212 216",
      800: "228 228 231",
      900: "244 244 245",
      950: "255 255 255",
    },
  },
  {
    id: "nord",
    dark: {
      50: "236 239 244",
      100: "229 233 240",
      200: "216 222 233",
      300: "194 203 217",
      400: "152 166 188",
      500: "113 128 154",
      600: "86 98 122",
      700: "76 86 106",
      800: "67 76 94",
      900: "59 66 82",
      950: "46 52 64",
    },
    light: {
      50: "46 52 64",
      100: "59 66 82",
      200: "67 76 94",
      300: "76 86 106",
      400: "97 110 136",
      500: "123 136 161",
      600: "165 177 198",
      700: "200 209 224",
      800: "216 222 233",
      900: "229 233 240",
      950: "236 239 244",
    },
  },
  {
    id: "catppuccin",
    dark: {
      50: "235 240 255",
      100: "205 214 244",
      200: "186 194 222",
      300: "166 173 200",
      400: "147 153 178",
      500: "127 132 156",
      600: "108 112 134",
      700: "88 91 112",
      800: "49 50 68",
      900: "30 30 46",
      950: "17 17 27",
    },
    light: {
      50: "44 47 68",
      100: "76 79 105",
      200: "92 95 119",
      300: "108 111 133",
      400: "124 127 147",
      500: "140 143 161",
      600: "156 160 176",
      700: "188 192 204",
      800: "204 208 218",
      900: "230 233 239",
      950: "239 241 245",
    },
  },
  {
    id: "gruvbox",
    dark: {
      50: "251 241 199",
      100: "235 219 178",
      200: "213 196 161",
      300: "189 174 147",
      400: "168 153 132",
      500: "146 131 116",
      600: "124 111 100",
      700: "102 92 84",
      800: "80 73 69",
      900: "50 48 47",
      950: "29 32 33",
    },
    light: {
      50: "40 40 40",
      100: "60 56 54",
      200: "80 73 69",
      300: "102 92 84",
      400: "124 111 100",
      500: "146 131 116",
      600: "168 153 132",
      700: "213 196 161",
      800: "235 219 178",
      900: "242 229 188",
      950: "251 241 199",
    },
  },
  {
    id: "high-contrast",
    dark: {
      50: "255 255 255",
      100: "250 250 250",
      200: "240 240 240",
      300: "220 220 220",
      400: "185 185 185",
      500: "145 145 145",
      600: "110 110 110",
      700: "82 82 82",
      800: "52 52 52",
      900: "20 20 20",
      950: "0 0 0",
    },
    light: {
      50: "0 0 0",
      100: "10 10 10",
      200: "24 24 24",
      300: "42 42 42",
      400: "68 68 68",
      500: "96 96 96",
      600: "140 140 140",
      700: "175 175 175",
      800: "205 205 205",
      900: "238 238 238",
      950: "255 255 255",
    },
  },
];

export const ACCENT_PRESETS: readonly AccentPresetDefinition[] = [
  {
    id: "blue",
    hex: "#3b82f6",
    scale: {
      50: "239 246 255",
      100: "219 234 254",
      200: "191 219 254",
      300: "147 197 253",
      400: "96 165 250",
      500: "59 130 246",
      600: "37 99 235",
      700: "29 78 216",
      800: "30 64 175",
      900: "30 58 138",
      950: "23 37 84",
    },
  },
  {
    id: "emerald",
    hex: "#10b981",
    scale: {
      50: "236 253 245",
      100: "209 250 229",
      200: "167 243 208",
      300: "110 231 183",
      400: "52 211 153",
      500: "16 185 129",
      600: "5 150 105",
      700: "4 120 87",
      800: "6 95 70",
      900: "6 78 59",
      950: "2 44 34",
    },
  },
  {
    id: "violet",
    hex: "#8b5cf6",
    scale: {
      50: "245 243 255",
      100: "237 233 254",
      200: "221 214 254",
      300: "196 181 253",
      400: "167 139 250",
      500: "139 92 246",
      600: "124 58 237",
      700: "109 40 217",
      800: "91 33 182",
      900: "76 29 149",
      950: "46 16 101",
    },
  },
  {
    id: "amber",
    hex: "#f59e0b",
    scale: {
      50: "255 251 235",
      100: "254 243 199",
      200: "253 230 138",
      300: "252 211 77",
      400: "251 191 36",
      500: "245 158 11",
      600: "217 119 6",
      700: "180 83 9",
      800: "146 64 14",
      900: "120 53 15",
      950: "69 26 3",
    },
  },
  {
    id: "rose",
    hex: "#f43f5e",
    scale: {
      50: "255 241 242",
      100: "255 228 230",
      200: "254 205 211",
      300: "253 164 175",
      400: "251 113 133",
      500: "244 63 94",
      600: "225 29 72",
      700: "190 18 60",
      800: "159 18 57",
      900: "136 19 55",
      950: "76 5 25",
    },
  },
  {
    id: "cyan",
    hex: "#06b6d4",
    scale: {
      50: "236 254 255",
      100: "207 250 254",
      200: "165 243 252",
      300: "103 232 249",
      400: "34 211 238",
      500: "6 182 212",
      600: "8 145 178",
      700: "14 116 144",
      800: "21 94 117",
      900: "22 78 99",
      950: "8 51 68",
    },
  },
];

const COLOR_PRESET_MAP = new Map<ColorPresetId, ColorPresetDefinition>(
  COLOR_PRESETS.map((p) => [p.id, p])
);

const ACCENT_PRESET_MAP = new Map<AccentPresetId, AccentPresetDefinition>(
  ACCENT_PRESETS.map((a) => [a.id, a])
);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

function parseHexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim();
  if (!HEX_COLOR_RE.test(clean)) return null;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return [r, g, b];
}

function mixRgb(
  base: [number, number, number],
  target: [number, number, number],
  weight: number
): string {
  const r = Math.round(base[0] * (1 - weight) + target[0] * weight);
  const g = Math.round(base[1] * (1 - weight) + target[1] * weight);
  const b = Math.round(base[2] * (1 - weight) + target[2] * weight);
  return `${r} ${g} ${b}`;
}

export function generateAccentScaleFromHex(hex: string): PaletteScale | null {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return null;
  const white: [number, number, number] = [255, 255, 255];
  const black: [number, number, number] = [0, 0, 0];

  return {
    50: mixRgb(rgb, white, 0.92),
    100: mixRgb(rgb, white, 0.84),
    200: mixRgb(rgb, white, 0.68),
    300: mixRgb(rgb, white, 0.48),
    400: mixRgb(rgb, white, 0.24),
    500: `${rgb[0]} ${rgb[1]} ${rgb[2]}`,
    600: mixRgb(rgb, black, 0.16),
    700: mixRgb(rgb, black, 0.32),
    800: mixRgb(rgb, black, 0.48),
    900: mixRgb(rgb, black, 0.62),
    950: mixRgb(rgb, black, 0.78),
  };
}

export function sanitizeThemeMode(
  value: unknown,
  fallback: ThemeMode = DEFAULT_THEME_MODE
): ThemeMode {
  if (value === "dark" || value === "light" || value === "system") {
    return value;
  }
  return fallback;
}

export function sanitizeColorPreset(
  value: unknown,
  fallback: ColorPresetId = DEFAULT_COLOR_PRESET
): ColorPresetId {
  if (typeof value === "string" && COLOR_PRESET_MAP.has(value as ColorPresetId)) {
    return value as ColorPresetId;
  }
  return fallback;
}

export function sanitizeAccentColor(
  value: unknown,
  fallback: AccentColor = DEFAULT_ACCENT_COLOR
): AccentColor {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().toLowerCase();
  if (ACCENT_PRESET_MAP.has(trimmed as AccentPresetId)) {
    return trimmed as AccentPresetId;
  }
  if (isValidHexColor(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function getColorPreset(id: ColorPresetId): ColorPresetDefinition {
  return COLOR_PRESET_MAP.get(id) ?? COLOR_PRESETS[0];
}

export function isAccentPresetId(value: string): value is AccentPresetId {
  return ACCENT_PRESET_MAP.has(value as AccentPresetId);
}

export function resolveAccentHex(accent: AccentColor): string {
  const preset = ACCENT_PRESET_MAP.get(accent as AccentPresetId);
  if (preset) return preset.hex;
  if (isValidHexColor(accent)) return accent.trim().toLowerCase();
  return ACCENT_PRESETS[0].hex;
}

export function resolveAccentScale(accent: AccentColor): PaletteScale {
  const preset = ACCENT_PRESET_MAP.get(accent as AccentPresetId);
  if (preset) return preset.scale;
  const generated = generateAccentScaleFromHex(accent);
  if (generated) return generated;
  return ACCENT_PRESETS[0].scale;
}
