// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { DirectoryListing, SystemLocations } from "../types";

const mockGetSystemLocations = vi.fn<() => Promise<SystemLocations>>();
const mockReadDirectory = vi.fn<(path: string, force?: boolean) => Promise<DirectoryListing>>();

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

vi.mock("../api", () => ({
  apiGetAppVersion: vi.fn().mockResolvedValue("0.12.0"),
  apiGetSystemLocations: () => mockGetSystemLocations(),
  apiReadDirectory: (...args: [string, boolean?]) => mockReadDirectory(...args),
  apiReadFilePreview: vi.fn().mockResolvedValue(null),
  apiReadFileChunk: vi.fn().mockResolvedValue(null),
  apiListTransferJobs: vi.fn().mockResolvedValue([]),
  apiLoadConfigFile: vi.fn().mockResolvedValue(""),
  apiSaveConfigFile: vi.fn().mockResolvedValue("settings.json"),
  apiGetDefaultConfigPath: vi.fn().mockResolvedValue("C:/Users/demo/settings.json"),
  apiGetLogFilePath: vi.fn().mockResolvedValue("C:/Users/demo/logs/rfm.jsonl"),
  apiReadLogs: vi.fn().mockResolvedValue([]),
  apiSetLogFormat: vi.fn().mockResolvedValue(undefined),
  apiSetLogLevel: vi.fn().mockResolvedValue(undefined),
  apiSetQueueRetention: vi.fn().mockResolvedValue([]),
  apiGetSystemClipboardFiles: vi.fn().mockResolvedValue(null),
  apiSetSystemClipboardFiles: vi.fn().mockResolvedValue(undefined),
  apiCheckTransferConflicts: vi.fn().mockResolvedValue([]),
  apiEnqueueTransfer: vi.fn().mockResolvedValue({}),
  apiWriteFrontendLog: vi.fn().mockResolvedValue(undefined),
  apiOpenItem: vi.fn().mockResolvedValue(undefined),
  apiOpenTerminal: vi.fn().mockResolvedValue(undefined),
  apiRevealInShell: vi.fn().mockResolvedValue(undefined),
  apiSupportsNativeContextMenu: vi.fn().mockResolvedValue(true),
  apiShowNativeContextMenu: vi.fn().mockResolvedValue({ invoked: false }),
  apiCreateDirectory: vi.fn().mockResolvedValue("C:/Users/demo/New"),
  apiCreateFile: vi.fn().mockResolvedValue("C:/Users/demo/new.txt"),
  apiRenameItem: vi.fn().mockResolvedValue("C:/Users/demo/renamed"),
  apiComputeChecksum: vi.fn().mockResolvedValue({
    path: "",
    size: 0,
    modifiedMs: 0,
    algorithm: "sha256",
    digest: "",
    cancelled: false,
    elapsedMs: 1,
  }),
  apiCancelChecksum: vi.fn().mockResolvedValue(true),
  apiExtractArchive: vi.fn().mockResolvedValue("C:/Users/demo/out"),
  apiCompressToZip: vi.fn().mockResolvedValue("C:/Users/demo/out.zip"),
  apiUndoBatchRename: vi.fn().mockResolvedValue(0),
  apiStartNativeDrag: vi.fn().mockResolvedValue(undefined),
  isTauriRuntime: () => false,
}));

import { App } from "../App";
import { useAppStore } from "../store/useAppStore";

const INITIAL_LOCATIONS: SystemLocations = {
  osPlatform: "windows",
  homeDir: "C:/Users/demo",
  specialLocations: [
    { id: "home", label: "Home", path: "C:/Users/demo", icon: "home" },
    { id: "desktop", label: "Desktop", path: "C:/Users/demo/Desktop", icon: "monitor" },
  ],
  volumes: [
    {
      name: "C: (Local Disk)",
      mountPoint: "C:/",
      fileSystem: "NTFS",
      totalSpace: 100 * 1024 ** 3,
      availableSpace: 40 * 1024 ** 3,
      isRemovable: false,
    },
  ],
};

const UPDATED_LOCATIONS: SystemLocations = {
  ...INITIAL_LOCATIONS,
  volumes: [
    {
      name: "C: (Local Disk)",
      mountPoint: "C:/",
      fileSystem: "NTFS",
      totalSpace: 100 * 1024 ** 3,
      availableSpace: 32 * 1024 ** 3,
      isRemovable: false,
    },
    {
      name: "R: (RamDisk)",
      mountPoint: "R:/",
      fileSystem: "NTFS",
      totalSpace: 16 * 1024 ** 3,
      availableSpace: 15 * 1024 ** 3,
      isRemovable: true,
    },
  ],
};

describe("App & Sidebar live refresh + bilingual switching integration", () => {
  const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.getBoundingClientRect = function () {
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        bottom: 600,
        right: 800,
        width: 800,
        height: 600,
        toJSON: () => ({}),
      } as DOMRect;
    };
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    mockReadDirectory.mockResolvedValue({
      path: "C:/Users/demo",
      parentPath: "C:/Users",
      entries: [],
      totalFiles: 0,
      totalDirs: 0,
      totalSize: 0,
      fromCache: false,
      elapsedMs: 1,
    });
    mockGetSystemLocations.mockResolvedValue(INITIAL_LOCATIONS);
    useAppStore.getState().resetToFactoryDefaults();
    useAppStore.getState().setLanguage("en");
  });

  afterEach(() => {
    cleanup();
    Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    globalThis.ResizeObserver = originalResizeObserver;
  });

  it("refreshes sidebar drives and free space dynamically on window focus and manual refresh (v0.7.2 regression)", async () => {
    render(<App />);

    // Wait for initial drive to appear
    expect(await screen.findByText("C: (Local Disk)")).toBeInTheDocument();
    expect(screen.queryByText("R: (RamDisk)")).not.toBeInTheDocument();

    // Simulate a new RAM disk being mounted and C: free space changing
    mockGetSystemLocations.mockResolvedValue(UPDATED_LOCATIONS);

    // Trigger window focus event (which App listens to for real-time drive sync)
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(await screen.findByText("R: (RamDisk)")).toBeInTheDocument();
    expect(screen.getByText(/32(\.00)? GB/)).toBeInTheDocument();
  });

  it("switches UI language live between English and Traditional Chinese without restart (v0.8.0 regression)", async () => {
    render(<App />);

    // Initial English UI
    expect(await screen.findByText("C: (Local Disk)")).toBeInTheDocument();
    expect(screen.getByText("Desktop")).toBeInTheDocument();
    expect(screen.getByTestId("toolbar-settings")).toHaveTextContent("Settings");

    // Open Settings modal and switch language to zh-TW
    fireEvent.click(screen.getByTestId("toolbar-settings"));
    const zhBtn = await screen.findByRole("button", { name: /繁體中文/ });
    fireEvent.click(zhBtn);

    // Verify immediate live re-render across Toolbar, Sidebar Quick Access, and normalized Local Disk label
    await waitFor(() => {
      expect(screen.getByTestId("toolbar-settings")).toHaveTextContent("設定");
      expect(screen.getByText("桌面 (Desktop)")).toBeInTheDocument();
      expect(screen.getByText("C: (本機磁碟)")).toBeInTheDocument();
    });

    // Switch back to English and verify immediate restoration
    const enBtn = screen.getByRole("button", { name: /^English$/ });
    fireEvent.click(enBtn);

    await waitFor(() => {
      expect(screen.getByTestId("toolbar-settings")).toHaveTextContent("Settings");
      expect(screen.getByText("Desktop")).toBeInTheDocument();
      expect(screen.getByText("C: (Local Disk)")).toBeInTheDocument();
    });
  });

  it("supports toggling sidebar visibility via toolbar and Ctrl+B, plus horizontal drag-resize and double-click reset", async () => {
    render(<App />);

    const sidebar = await screen.findByTestId("sidebar");
    expect(sidebar).toHaveStyle({ width: "224px" });

    // Drag right-edge handle to resize sidebar width
    const widthHandle = screen.getByTestId("sidebar-width-resize-handle");
    fireEvent.mouseDown(widthHandle, { clientX: 224 });
    fireEvent.mouseMove(window, { clientX: 300 });
    fireEvent.mouseUp(window);
    expect(screen.getByTestId("sidebar")).toHaveStyle({ width: "300px" });

    // Double-click resets back to default 224px
    fireEvent.doubleClick(widthHandle);
    expect(screen.getByTestId("sidebar")).toHaveStyle({ width: "224px" });

    // Hide via toolbar button
    fireEvent.click(screen.getByTestId("toolbar-sidebar-toggle"));
    expect(screen.queryByTestId("sidebar")).not.toBeInTheDocument();

    // Show via Ctrl+B shortcut
    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(await screen.findByTestId("sidebar")).toBeInTheDocument();
  });

  it("supports customizing sidebar blocks: show/hide, collapse, reorder, vertical height resize, and empty-state restore", async () => {
    render(<App />);
    expect(await screen.findByText("C: (Local Disk)")).toBeInTheDocument();

    // Collapse Quick Access block
    fireEvent.click(screen.getByTestId("sidebar-collapse-quickAccess"));
    expect(
      screen.queryByTestId("sidebar-block-content-quickAccess")
    ).not.toBeInTheDocument();

    // Expand Quick Access block again
    fireEvent.click(screen.getByTestId("sidebar-collapse-quickAccess"));
    expect(
      screen.getByTestId("sidebar-block-content-quickAccess")
    ).toBeInTheDocument();

    // Vertically resize Drives block height and double-click to restore auto height
    const drivesResize = screen.getByTestId("sidebar-block-resize-drives");
    fireEvent.mouseDown(drivesResize, { clientY: 200 });
    fireEvent.mouseMove(window, { clientY: 280 });
    fireEvent.mouseUp(window);
    expect(useAppStore.getState().sidebarBlocks.find((b) => b.id === "drives")?.heightPx).not.toBeNull();

    fireEvent.doubleClick(drivesResize);
    expect(useAppStore.getState().sidebarBlocks.find((b) => b.id === "drives")?.heightPx).toBeNull();

    // Verify mouse-event drag-and-drop reordering directly on block headers (WebView2-safe)
    const quickAccessBlock = screen.getByTestId("sidebar-block-quickAccess");
    const bookmarksBlock = screen.getByTestId("sidebar-block-bookmarks");
    const drivesBlock = screen.getByTestId("sidebar-block-drives");
    vi.spyOn(quickAccessBlock, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 40, top: 40, bottom: 140, left: 0, right: 224, width: 224, height: 100, toJSON: () => ({}),
    });
    vi.spyOn(bookmarksBlock, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 140, top: 140, bottom: 240, left: 0, right: 224, width: 224, height: 100, toJSON: () => ({}),
    });
    vi.spyOn(drivesBlock, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 240, top: 240, bottom: 340, left: 0, right: 224, width: 224, height: 100, toJSON: () => ({}),
    });

    const drivesHeader = screen.getByTestId("sidebar-block-header-drives");
    fireEvent.mouseDown(drivesHeader, { button: 0, clientY: 250 });
    fireEvent.mouseMove(window, { clientY: 80 });
    fireEvent.mouseUp(window);

    expect(useAppStore.getState().sidebarBlocks.map((b) => b.id)).toEqual([
      "drives",
      "quickAccess",
      "bookmarks",
    ]);

    // Close all three blocks directly via each block header's X button
    fireEvent.click(screen.getByTestId("sidebar-close-quickAccess"));
    fireEvent.click(screen.getByTestId("sidebar-close-bookmarks"));
    fireEvent.click(screen.getByTestId("sidebar-close-drives"));

    expect(screen.getByTestId("sidebar-empty-state")).toBeInTheDocument();

    // Restore default blocks
    fireEvent.click(screen.getByTestId("sidebar-restore-blocks"));
    expect(screen.getByTestId("sidebar-block-quickAccess")).toBeInTheDocument();
    expect(screen.getByTestId("sidebar-block-bookmarks")).toBeInTheDocument();
    expect(screen.getByTestId("sidebar-block-drives")).toBeInTheDocument();

    // Close entire sidebar directly from sidebar header button
    fireEvent.click(screen.getByTestId("sidebar-close-panel"));
    expect(screen.queryByTestId("sidebar")).not.toBeInTheDocument();
  });

  it("supports sorting bookmarks A-Z and mouse drag-reordering without triggering navigation", async () => {
    render(<App />);
    expect(await screen.findByText("C: (Local Disk)")).toBeInTheDocument();

    // Sort button is disabled with 0 bookmarks
    const sortBtn = screen.getByTestId("sidebar-sort-bookmarks");
    expect(sortBtn).toBeDisabled();

    // Add unsorted bookmarks
    act(() => {
      useAppStore.getState().addBookmarks([
        { label: "Zebra", path: "D:/zebra" },
        { label: "alpha 10", path: "D:/alpha10" },
        { label: "Alpha 2", path: "D:/alpha2" },
      ]);
    });

    expect(sortBtn).not.toBeDisabled();

    // Click Sort A-Z
    fireEvent.click(sortBtn);
    expect(useAppStore.getState().bookmarks.map((b) => b.label)).toEqual([
      "Alpha 2",
      "alpha 10",
      "Zebra",
    ]);

    // Click again while already A-Z -> toggles to Z-A
    fireEvent.click(sortBtn);
    expect(useAppStore.getState().bookmarks.map((b) => b.label)).toEqual([
      "Zebra",
      "alpha 10",
      "Alpha 2",
    ]);

    // Click a third time -> toggles back to A-Z
    fireEvent.click(sortBtn);
    expect(useAppStore.getState().bookmarks.map((b) => b.label)).toEqual([
      "Alpha 2",
      "alpha 10",
      "Zebra",
    ]);

    // Drag Zebra (index 2) to Alpha 2 (index 0)
    const item0 = screen.getByTestId("sidebar-bookmark-item-0");
    const item1 = screen.getByTestId("sidebar-bookmark-item-1");
    const item2 = screen.getByTestId("sidebar-bookmark-item-2");
    vi.spyOn(item0, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 100, top: 100, bottom: 128, left: 0, right: 224, width: 224, height: 28, toJSON: () => ({}),
    });
    vi.spyOn(item1, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 128, top: 128, bottom: 156, left: 0, right: 224, width: 224, height: 28, toJSON: () => ({}),
    });
    vi.spyOn(item2, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 156, top: 156, bottom: 184, left: 0, right: 224, width: 224, height: 28, toJSON: () => ({}),
    });

    const activePane = useAppStore.getState().activePane;
    const beforeTabPath = useAppStore
      .getState()
      .panes[activePane].tabs.find(
        (t) => t.id === useAppStore.getState().panes[activePane].activeTabId
      )?.path;

    fireEvent.mouseDown(item2, { button: 0, clientY: 170 });
    fireEvent.mouseMove(window, { clientY: 110 });
    fireEvent.mouseUp(window);

    expect(useAppStore.getState().bookmarks.map((b) => b.label)).toEqual([
      "Zebra",
      "Alpha 2",
      "alpha 10",
    ]);

    // Ensure dragging did not navigate the active tab
    const afterDragTabPath = useAppStore
      .getState()
      .panes[activePane].tabs.find(
        (t) => t.id === useAppStore.getState().panes[activePane].activeTabId
      )?.path;
    expect(afterDragTabPath).toBe(beforeTabPath);

    // Wait for justDraggedBookmarkRef timeout to clear, then verify normal click still navigates
    await new Promise((r) => setTimeout(r, 10));
    fireEvent.click(screen.getByText("Zebra"));
    await waitFor(() => {
      const currentPath = useAppStore
        .getState()
        .panes[activePane].tabs.find(
          (t) => t.id === useAppStore.getState().panes[activePane].activeTabId
        )?.path;
      expect(currentPath).toBe("D:/zebra");
    });
  });

  it("supports bookmark groups, right-click context menus, inline rename, drag-into-group, and Ctrl/Middle-click new tab", async () => {
    render(<App />);
    expect(await screen.findByText("C: (Local Disk)")).toBeInTheDocument();

    act(() => {
      useAppStore.getState().addBookmarks([
        { label: "Z-App", path: "D:/z-app" },
        { label: "A-App", path: "D:/a-app" },
        { label: "Docs", path: "D:/docs" },
      ]);
    });

    // 1. Create a new bookmark group via header '+' button
    fireEvent.click(screen.getByTestId("sidebar-add-bookmark-group"));
    const newGroupInput = screen.getByTestId("sidebar-new-group-input");
    fireEvent.change(newGroupInput, { target: { value: "Work" } });
    fireEvent.keyDown(newGroupInput, { key: "Enter" });

    expect(useAppStore.getState().bookmarkGroups.map((g) => g.name)).toEqual([
      "Work",
    ]);
    const workGroupId = useAppStore.getState().bookmarkGroups[0].id;

    // 2. Right-click bookmark -> Move to Group "Work"
    const zAppRow = screen.getByText("Z-App").closest("[data-bookmark-path]")!;
    fireEvent.contextMenu(zAppRow, { clientX: 60, clientY: 160 });
    expect(screen.getByTestId("bookmark-context-menu")).toBeInTheDocument();
    fireEvent.click(
      screen.getByTestId(`bookmark-ctx-move-group-${workGroupId}`)
    );
    expect(
      useAppStore.getState().bookmarks.find((b) => b.path === "D:/z-app")
        ?.groupId
    ).toBe(workGroupId);

    // 3. Verify Groups render at top, ungrouped below
    const listEl = screen.getByTestId("sidebar-bookmarks-list");
    const groupEl = screen.getByTestId(`sidebar-bookmark-group-${workGroupId}`);
    const docsEl = screen.getByText("Docs").closest("[data-bookmark-path]")!;
    expect(
      groupEl.compareDocumentPosition(docsEl) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(listEl).toContainElement(groupEl);

    // 4. Right-click bookmark -> Inline Rename
    fireEvent.contextMenu(docsEl, { clientX: 60, clientY: 220 });
    fireEvent.click(screen.getByTestId("bookmark-ctx-rename"));
    const renameInput = screen.getByTestId("sidebar-rename-bookmark-input");
    fireEvent.change(renameInput, { target: { value: "Team Docs" } });
    fireEvent.keyDown(renameInput, { key: "Enter" });
    expect(
      useAppStore.getState().bookmarks.find((b) => b.path === "D:/docs")?.label
    ).toBe("Team Docs");

    // 5. Drag A-App onto Work group header -> moves A-App into Work group
    const workHeader = screen.getByTestId(
      `sidebar-bookmark-group-header-${workGroupId}`
    );
    const aAppRow = screen.getByText("A-App").closest("[data-bookmark-path]")!;
    vi.spyOn(workHeader, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 100, top: 100, bottom: 124, left: 0, right: 224, width: 224, height: 24, toJSON: () => ({}),
    });
    vi.spyOn(aAppRow, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 200, top: 200, bottom: 228, left: 0, right: 224, width: 224, height: 28, toJSON: () => ({}),
    });
    fireEvent.mouseDown(aAppRow, { button: 0, clientY: 214 });
    fireEvent.mouseMove(window, { clientY: 112 });
    fireEvent.mouseUp(window);
    expect(
      useAppStore.getState().bookmarks.find((b) => b.path === "D:/a-app")
        ?.groupId
    ).toBe(workGroupId);

    // 6. Right-click Work group header -> Sort Group A-Z, then Delete Group (ungroups items)
    fireEvent.contextMenu(workHeader, { clientX: 60, clientY: 112 });
    fireEvent.click(screen.getByTestId("bookmark-group-ctx-sort"));
    expect(
      useAppStore
        .getState()
        .bookmarks.filter((b) => b.groupId === workGroupId)
        .map((b) => b.label)
    ).toEqual(["A-App", "Z-App"]);

    fireEvent.contextMenu(workHeader, { clientX: 60, clientY: 112 });
    fireEvent.click(screen.getByTestId("bookmark-group-ctx-delete"));
    expect(useAppStore.getState().bookmarkGroups).toEqual([]);
    expect(useAppStore.getState().bookmarks.length).toBe(3);

    // 7. Ctrl+Click and Middle-Click on a bookmark open new tabs
    const pane = useAppStore.getState().activePane;
    const initialTabCount = useAppStore.getState().panes[pane].tabs.length;
    await new Promise((r) => setTimeout(r, 10));
    fireEvent.click(screen.getByText("Team Docs"), { ctrlKey: true });
    expect(useAppStore.getState().panes[pane].tabs.length).toBe(
      initialTabCount + 1
    );

    const aAppRowAfter = screen
      .getByText("A-App")
      .closest("[data-bookmark-path]")!;
    fireEvent(
      aAppRowAfter,
      new MouseEvent("auxclick", { bubbles: true, button: 1 })
    );
    expect(useAppStore.getState().panes[pane].tabs.length).toBe(
      initialTabCount + 2
    );
  });
});
