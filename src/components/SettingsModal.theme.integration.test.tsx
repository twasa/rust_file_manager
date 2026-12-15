// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SettingsModal } from "./SettingsModal";
import { useAppStore, disableConfigAutoSave } from "../store/useAppStore";

describe("SettingsModal color style controls", () => {
  beforeEach(() => {
    disableConfigAutoSave();
    useAppStore.getState().resetToFactoryDefaults();
  });

  it("switches theme mode, color preset, accent color, custom hex, and resets to defaults", () => {
    render(<SettingsModal visible={true} initialTab="appearance" onClose={() => {}} />);

    fireEvent.click(screen.getByTestId("theme-option-system"));
    expect(useAppStore.getState().theme).toBe("system");

    fireEvent.click(screen.getByTestId("color-preset-option-nord"));
    expect(useAppStore.getState().colorPreset).toBe("nord");
    expect(useAppStore.getState().accentColor).toBe("cyan");

    fireEvent.click(screen.getByTestId("color-preset-option-synthwave"));
    expect(useAppStore.getState().colorPreset).toBe("synthwave");
    expect(useAppStore.getState().accentColor).toBe("pink");

    fireEvent.click(screen.getByTestId("accent-option-violet"));
    expect(useAppStore.getState().accentColor).toBe("violet");

    fireEvent.change(screen.getByTestId("accent-custom-input"), {
      target: { value: "#e11d48" },
    });
    expect(useAppStore.getState().accentColor).toBe("#e11d48");

    fireEvent.click(screen.getByTestId("reset-color-style-btn"));
    expect(useAppStore.getState().theme).toBe("dark");
    expect(useAppStore.getState().colorPreset).toBe("slate");
    expect(useAppStore.getState().accentColor).toBe("blue");
  });
});
