// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ContextMenu, type ContextMenuActionId, type ContextMenuState } from "./ContextMenu";
import { useAppStore } from "../store/useAppStore";
import type { FileEntry } from "../types";

const sampleDirs: FileEntry[] = [
  {
    name: "01_Architecture",
    path: "D:/Demo/01_Architecture",
    isDir: true,
    isSymlink: false,
    isHidden: false,
    isReadonly: false,
    size: 0,
    modifiedMs: 1_700_000_000_000,
    createdMs: 1_700_000_000_000,
    extension: "",
    kind: "directory",
  },
  {
    name: "04_Documents",
    path: "D:/Demo/04_Documents",
    isDir: true,
    isSymlink: false,
    isHidden: false,
    isReadonly: false,
    size: 0,
    modifiedMs: 1_700_000_000_000,
    createdMs: 1_700_000_000_000,
    extension: "",
    kind: "directory",
  },
];

describe("ContextMenu strongly-typed action dispatch integration", () => {
  beforeEach(() => {
    useAppStore.getState().resetToFactoryDefaults();
  });

  afterEach(() => {
    cleanup();
  });

  it.each(["en", "zh-TW"] as const)(
    "dispatches identical strongly-typed ContextMenuActionId values in %s locale",
    (lang) => {
      useAppStore.getState().setLanguage(lang);
      const onAction = vi.fn<(action: ContextMenuActionId, entry: FileEntry | null) => void>();
      const onClose = vi.fn();

      const menu: ContextMenuState = {
        visible: true,
        x: 100,
        y: 100,
        pane: "left",
        targetEntry: sampleDirs[1],
        selectedEntries: sampleDirs,
        currentDirPath: "D:/Demo",
      };

      const { container } = render(
        <ContextMenu menu={menu} hasClipboard={true} onClose={onClose} onAction={onAction} />
      );

      const expectedActions: ContextMenuActionId[] = [
        "bookmark_selected_dirs",
        "copy",
        "cut",
        "batch_rename",
        "compress_zip",
        "details",
        "trash",
        "delete_permanent",
      ];

      for (const actionId of expectedActions) {
        const btn = container.querySelector<HTMLButtonElement>(
          `button[data-context-action="${actionId}"]`
        );
        expect(btn, `Missing action button for ${actionId} in ${lang}`).not.toBeNull();
        fireEvent.click(btn!);
        const expectedTarget = actionId === "bookmark_selected_dirs" ? null : sampleDirs[1];
        expect(onAction).toHaveBeenLastCalledWith(actionId, expectedTarget);
      }
    }
  );

  it("disables paste_here on empty-space menu when clipboard is empty and enables it when populated", () => {
    useAppStore.getState().setLanguage("en");
    const onAction = vi.fn();
    const emptyMenu: ContextMenuState = {
      visible: true,
      x: 50,
      y: 50,
      pane: "left",
      targetEntry: null,
      selectedEntries: [],
      currentDirPath: "D:/Demo",
    };

    const { container, rerender } = render(
      <ContextMenu menu={emptyMenu} hasClipboard={false} onClose={vi.fn()} onAction={onAction} />
    );

    const pasteBtnDisabled = container.querySelector<HTMLButtonElement>(
      'button[data-context-action="paste_here"]'
    );
    expect(pasteBtnDisabled).toBeDisabled();
    expect(screen.getByText(/Current Folder Properties/i)).toBeInTheDocument();

    rerender(
      <ContextMenu menu={emptyMenu} hasClipboard={true} onClose={vi.fn()} onAction={onAction} />
    );

    const pasteBtnEnabled = container.querySelector<HTMLButtonElement>(
      'button[data-context-action="paste_here"]'
    );
    expect(pasteBtnEnabled).toBeEnabled();
    fireEvent.click(pasteBtnEnabled!);
    expect(onAction).toHaveBeenCalledWith("paste_here", null);
  });

  it("shows native_context_menu only when supportsNativeMenu is true for items and empty space", () => {
    useAppStore.getState().setLanguage("en");
    const onAction = vi.fn();
    const itemMenu: ContextMenuState = {
      visible: true,
      x: 80,
      y: 80,
      pane: "left",
      targetEntry: sampleDirs[0],
      selectedEntries: [sampleDirs[0]],
      currentDirPath: "D:/Demo",
    };
    const emptyMenu: ContextMenuState = {
      visible: true,
      x: 80,
      y: 80,
      pane: "left",
      targetEntry: null,
      selectedEntries: [],
      currentDirPath: "D:/Demo",
    };

    const { container, rerender } = render(
      <ContextMenu
        menu={itemMenu}
        hasClipboard={false}
        supportsNativeMenu={false}
        onClose={vi.fn()}
        onAction={onAction}
      />
    );
    expect(
      container.querySelector('button[data-context-action="native_context_menu"]')
    ).toBeNull();

    rerender(
      <ContextMenu
        menu={itemMenu}
        hasClipboard={false}
        supportsNativeMenu={true}
        onClose={vi.fn()}
        onAction={onAction}
      />
    );
    const itemNativeBtn = container.querySelector<HTMLButtonElement>(
      'button[data-context-action="native_context_menu"]'
    );
    expect(itemNativeBtn).not.toBeNull();
    fireEvent.click(itemNativeBtn!);
    expect(onAction).toHaveBeenLastCalledWith("native_context_menu", sampleDirs[0]);

    rerender(
      <ContextMenu
        menu={emptyMenu}
        hasClipboard={false}
        supportsNativeMenu={true}
        onClose={vi.fn()}
        onAction={onAction}
      />
    );
    const emptyNativeBtn = container.querySelector<HTMLButtonElement>(
      'button[data-context-action="native_context_menu"]'
    );
    expect(emptyNativeBtn).not.toBeNull();
    fireEvent.click(emptyNativeBtn!);
    expect(onAction).toHaveBeenLastCalledWith("native_context_menu", null);

    rerender(
      <ContextMenu
        menu={emptyMenu}
        hasClipboard={false}
        supportsNativeMenu={false}
        onClose={vi.fn()}
        onAction={onAction}
      />
    );
    expect(
      container.querySelector('button[data-context-action="native_context_menu"]')
    ).toBeNull();
  });
});
