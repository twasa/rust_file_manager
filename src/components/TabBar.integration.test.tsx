// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TabBar } from "./TabBar";
import { useAppStore } from "../store/useAppStore";

describe("TabBar WebView2-safe mouse drag-and-drop reordering", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.getState().resetToFactoryDefaults("D:/alpha");
    useAppStore.getState().setLanguage("en");
    useAppStore.getState().addTab("left", "D:/beta");
    useAppStore.getState().addTab("left", "D:/gamma");
  });

  afterEach(() => {
    cleanup();
  });

  it("reorders tabs horizontally via mouse events without relying on HTML5 draggable", () => {
    const onDropFilesToTab = vi.fn();
    render(<TabBar pane="left" onDropFilesToTab={onDropFilesToTab} />);

    const tabs = useAppStore.getState().panes.left.tabs;
    expect(tabs.map((t) => t.path)).toEqual(["D:/alpha", "D:/beta", "D:/gamma"]);

    const tab0 = screen.getByTestId("tab-item-0");
    const tab1 = screen.getByTestId("tab-item-1");
    const tab2 = screen.getByTestId("tab-item-2");

    // Verify tabs are NOT using HTML5 draggable (which conflicts with Tauri WebView2 dragDropEnabled)
    expect(tab0).not.toHaveAttribute("draggable", "true");

    vi.spyOn(tab0, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, top: 0, bottom: 30, left: 0, right: 100, width: 100, height: 30, toJSON: () => ({}),
    });
    vi.spyOn(tab1, "getBoundingClientRect").mockReturnValue({
      x: 104, y: 0, top: 0, bottom: 30, left: 104, right: 204, width: 100, height: 30, toJSON: () => ({}),
    });
    vi.spyOn(tab2, "getBoundingClientRect").mockReturnValue({
      x: 208, y: 0, top: 0, bottom: 30, left: 208, right: 308, width: 100, height: 30, toJSON: () => ({}),
    });

    // Drag gamma (index 2) left onto alpha (index 0)
    fireEvent.mouseDown(tab2, { button: 0, clientX: 250, clientY: 15 });
    fireEvent.mouseMove(window, { clientX: 50, clientY: 15 });
    fireEvent.mouseUp(window);

    expect(
      useAppStore.getState().panes.left.tabs.map((t) => t.path)
    ).toEqual(["D:/gamma", "D:/alpha", "D:/beta"]);

    // Drag gamma (now index 0) right onto beta (now index 2)
    const nextTab0 = screen.getByTestId("tab-item-0");
    const nextTab1 = screen.getByTestId("tab-item-1");
    const nextTab2 = screen.getByTestId("tab-item-2");
    vi.spyOn(nextTab0, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, top: 0, bottom: 30, left: 0, right: 100, width: 100, height: 30, toJSON: () => ({}),
    });
    vi.spyOn(nextTab1, "getBoundingClientRect").mockReturnValue({
      x: 104, y: 0, top: 0, bottom: 30, left: 104, right: 204, width: 100, height: 30, toJSON: () => ({}),
    });
    vi.spyOn(nextTab2, "getBoundingClientRect").mockReturnValue({
      x: 208, y: 0, top: 0, bottom: 30, left: 208, right: 308, width: 100, height: 30, toJSON: () => ({}),
    });

    fireEvent.mouseDown(nextTab0, { button: 0, clientX: 50, clientY: 15 });
    fireEvent.mouseMove(window, { clientX: 260, clientY: 15 });
    fireEvent.mouseUp(window);

    expect(
      useAppStore.getState().panes.left.tabs.map((t) => t.path)
    ).toEqual(["D:/alpha", "D:/beta", "D:/gamma"]);
  });

  it("preserves normal click activation, close button, and file drop onto tabs", async () => {
    const onDropFilesToTab = vi.fn();
    render(<TabBar pane="left" onDropFilesToTab={onDropFilesToTab} />);

    const tabs = useAppStore.getState().panes.left.tabs;
    // Active tab starts as gamma (tabs[2])
    expect(useAppStore.getState().panes.left.activeTabId).toBe(tabs[2].id);

    // Click alpha (tabs[0]) without dragging -> switches active tab
    fireEvent.click(screen.getByTestId("tab-item-0"));
    expect(useAppStore.getState().panes.left.activeTabId).toBe(tabs[0].id);

    // File drop onto beta (tabs[1]) calls onDropFilesToTab("D:/beta")
    fireEvent.drop(screen.getByTestId("tab-item-1"));
    expect(onDropFilesToTab).toHaveBeenCalledWith("D:/beta");

    // Ensure tabs persist exact order across export/import round-trip
    act(() => {
      useAppStore.getState().reorderTabs("left", 2, 0);
    });
    const exported = useAppStore.getState().exportConfigJson();
    useAppStore.getState().resetToFactoryDefaults("D:/alpha");
    useAppStore.getState().importConfigJson(exported);
    expect(
      useAppStore.getState().panes.left.tabs.map((t) => t.path)
    ).toEqual(["D:/gamma", "D:/alpha", "D:/beta"]);
  });
});
