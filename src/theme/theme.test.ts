// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  ACCENT_PRESETS,
  COLOR_PRESETS,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_COLOR_PRESET,
  PALETTE_SHADES,
  generateAccentScaleFromHex,
  isValidHexColor,
  resolveAccentScale,
  sanitizeAccentColor,
  sanitizeColorPreset,
  sanitizeThemeMode,
} from "./presets";
import {
  applyThemeToDocument,
  getSystemPrefersDark,
  resolveThemeMode,
} from "./applyTheme";

const RGB_TRIPLET_RE = /^\d{1,3} \d{1,3} \d{1,3}$/;

describe("theme presets", () => {
  it("defines 12 built-in color presets with complete dark/light RGB scales and defaultAccent", () => {
    const ids = COLOR_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      "slate",
      "neutral",
      "nord",
      "tokyo-night",
      "solarized",
      "catppuccin",
      "dracula",
      "synthwave",
      "everforest",
      "gruvbox",
      "rose-pine",
      "high-contrast",
    ]);

    const accentIds = new Set(ACCENT_PRESETS.map((a) => a.id));
    for (const preset of COLOR_PRESETS) {
      expect(accentIds.has(preset.defaultAccent)).toBe(true);
      for (const shade of PALETTE_SHADES) {
        expect(preset.dark[shade]).toMatch(RGB_TRIPLET_RE);
        expect(preset.light[shade]).toMatch(RGB_TRIPLET_RE);
      }
    }
  });

  it("defines 10 built-in accent presets with complete RGB scales", () => {
    const ids = ACCENT_PRESETS.map((a) => a.id);
    expect(ids).toEqual([
      "blue",
      "indigo",
      "violet",
      "pink",
      "rose",
      "orange",
      "amber",
      "emerald",
      "teal",
      "cyan",
    ]);

    for (const accent of ACCENT_PRESETS) {
      expect(isValidHexColor(accent.hex)).toBe(true);
      for (const shade of PALETTE_SHADES) {
        expect(accent.scale[shade]).toMatch(RGB_TRIPLET_RE);
      }
    }
  });

  it("generates a valid 11-shade RGB scale from a custom hex color", () => {
    const scale = generateAccentScaleFromHex("#ff5500");
    expect(scale).not.toBeNull();
    for (const shade of PALETTE_SHADES) {
      expect(scale![shade]).toMatch(RGB_TRIPLET_RE);
    }
    expect(scale![500]).toBe("255 85 0");
  });

  it("sanitizes invalid theme modes, color presets, and accent colors safely", () => {
    expect(sanitizeThemeMode("dark")).toBe("dark");
    expect(sanitizeThemeMode("light")).toBe("light");
    expect(sanitizeThemeMode("system")).toBe("system");
    expect(sanitizeThemeMode("invalid", "light")).toBe("light");

    expect(sanitizeColorPreset("nord")).toBe("nord");
    expect(sanitizeColorPreset("unknown")).toBe(DEFAULT_COLOR_PRESET);

    expect(sanitizeAccentColor("violet")).toBe("violet");
    expect(sanitizeAccentColor("#12Ab34")).toBe("#12ab34");
    expect(sanitizeAccentColor("#xyz")).toBe(DEFAULT_ACCENT_COLOR);
    expect(sanitizeAccentColor("not-a-color")).toBe(DEFAULT_ACCENT_COLOR);
  });

  it("falls back to default blue scale when resolving an invalid accent", () => {
    const fallback = resolveAccentScale("invalid");
    const blue = resolveAccentScale("blue");
    expect(fallback).toEqual(blue);
  });
});

describe("applyThemeToDocument", () => {
  it("resolves theme mode with OS preference when set to system", () => {
    expect(resolveThemeMode("dark", false)).toBe("dark");
    expect(resolveThemeMode("light", true)).toBe("light");
    expect(resolveThemeMode("system", true)).toBe("dark");
    expect(resolveThemeMode("system", false)).toBe("light");
  });

  it("applies classes, data attributes, and CSS variables to root element", () => {
    const root = document.createElement("html");
    const result = applyThemeToDocument(root, {
      theme: "system",
      colorPreset: "nord",
      accentColor: "emerald",
      prefersDark: true,
    });

    expect(result.resolvedTheme).toBe("dark");
    expect(root.classList.contains("dark")).toBe(true);
    expect(root.classList.contains("light")).toBe(false);
    expect(root.dataset.rfmColorPreset).toBe("nord");
    expect(root.dataset.rfmAccent).toBe("emerald");
    expect(root.style.getPropertyValue("--rfm-slate-950")).toMatch(RGB_TRIPLET_RE);
    expect(root.style.getPropertyValue("--rfm-accent-500")).toMatch(RGB_TRIPLET_RE);
    expect(result.themeTokens.bg).toMatch(/^rgb\(/);
    expect(result.themeTokens.accent).toMatch(/^rgb\(/);

    // Switching to light mode replaces dark class cleanly
    const lightResult = applyThemeToDocument(root, {
      theme: "light",
      colorPreset: "gruvbox",
      accentColor: "#cc6600",
      prefersDark: true,
    });
    expect(lightResult.resolvedTheme).toBe("light");
    expect(root.classList.contains("light")).toBe(true);
    expect(root.classList.contains("dark")).toBe(false);
    expect(root.dataset.rfmColorPreset).toBe("gruvbox");
    expect(root.style.getPropertyValue("--rfm-accent-500")).toBe("204 102 0");
  });

  it("handles missing matchMedia gracefully in test environments", () => {
    expect(typeof getSystemPrefersDark()).toBe("boolean");
  });
});
