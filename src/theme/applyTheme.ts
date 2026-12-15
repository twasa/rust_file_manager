import type {
  AccentColor,
  ColorPresetId,
  ExternalPluginThemeTokens,
  ResolvedTheme,
  ThemeMode,
} from "../types";
import {
  PALETTE_SHADES,
  getColorPreset,
  resolveAccentScale,
  sanitizeAccentColor,
  sanitizeColorPreset,
  sanitizeThemeMode,
} from "./presets";

export interface ApplyThemeOptions {
  theme: ThemeMode;
  colorPreset: ColorPresetId;
  accentColor: AccentColor;
  prefersDark?: boolean;
}

export interface AppliedThemeResult {
  resolvedTheme: ResolvedTheme;
  colorPreset: ColorPresetId;
  accentColor: AccentColor;
  themeTokens: ExternalPluginThemeTokens;
}

export function getSystemPrefersDark(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return true;
  }
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return true;
  }
}

export function resolveThemeMode(
  mode: ThemeMode,
  prefersDark: boolean
): ResolvedTheme {
  const safeMode = sanitizeThemeMode(mode);
  if (safeMode === "system") {
    return prefersDark ? "dark" : "light";
  }
  return safeMode;
}

export function buildExternalPluginThemeTokens(
  resolvedTheme: ResolvedTheme,
  colorPreset: ColorPresetId,
  accentColor: AccentColor
): ExternalPluginThemeTokens {
  const preset = getColorPreset(sanitizeColorPreset(colorPreset));
  const surfaceScale = resolvedTheme === "light" ? preset.light : preset.dark;
  const accentScale = resolveAccentScale(sanitizeAccentColor(accentColor));

  return {
    bg: `rgb(${surfaceScale[950]})`,
    surface: `rgb(${surfaceScale[900]})`,
    text: `rgb(${surfaceScale[100]})`,
    muted: `rgb(${surfaceScale[400]})`,
    border: `rgb(${surfaceScale[800]})`,
    accent: `rgb(${resolvedTheme === "light" ? accentScale[600] : accentScale[500]})`,
  };
}

export function applyThemeToDocument(
  root: HTMLElement,
  options: ApplyThemeOptions
): AppliedThemeResult {
  const prefersDark =
    typeof options.prefersDark === "boolean"
      ? options.prefersDark
      : getSystemPrefersDark();
  const resolvedTheme = resolveThemeMode(options.theme, prefersDark);
  const safePreset = sanitizeColorPreset(options.colorPreset);
  const safeAccent = sanitizeAccentColor(options.accentColor);

  const preset = getColorPreset(safePreset);
  const surfaceScale = resolvedTheme === "light" ? preset.light : preset.dark;
  const accentScale = resolveAccentScale(safeAccent);

  if (resolvedTheme === "light") {
    root.classList.remove("dark");
    root.classList.add("light");
  } else {
    root.classList.remove("light");
    root.classList.add("dark");
  }

  root.dataset.rfmColorPreset = safePreset;
  root.dataset.rfmAccent = safeAccent;

  for (const shade of PALETTE_SHADES) {
    root.style.setProperty(`--rfm-slate-${shade}`, surfaceScale[shade]);
    root.style.setProperty(`--rfm-accent-${shade}`, accentScale[shade]);
  }

  const themeTokens = buildExternalPluginThemeTokens(
    resolvedTheme,
    safePreset,
    safeAccent
  );

  return {
    resolvedTheme,
    colorPreset: safePreset,
    accentColor: safeAccent,
    themeTokens,
  };
}
