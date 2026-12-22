// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { DirectoryListing, FileEntry } from "../types";

// Mock the API module before importing components
const mockApiReadDirectory = vi.fn<
  (path: string, forceRefresh?: boolean) => Promise<DirectoryListing>
>();

vi.mock("../api", () => ({
  apiReadDirectory: (...args: [string, boolean?]) => mockApiReadDirectory(...args),
  apiOpenItem: vi.fn().mockResolvedValue(undefined),
  apiCreateDirectory: vi.fn().mockResolvedValue("D:/Projects/NewFolder"),
  apiCreateFile: vi.fn().mockResolvedValue("D:/Projects/new.txt"),
  apiRenameItem: vi.fn().mockResolvedValue("D:/Projects/renamed"),
  apiCheckTransferConflicts: vi.fn().mockResolvedValue([]),
  apiEnqueueTransfer: vi.fn().mockResolvedValue({}),
  apiStartNativeDrag: vi.fn().mockResolvedValue(undefined),
  apiSaveConfigFile: vi.fn().mockResolvedValue("settings.json"),
  isTauriRuntime: () => false,
}));

import { FilePane } from "./FilePane";
import { useAppStore } from "../store/useAppStore";

function makeEntry(overrides: Partial<FileEntry> & { name: string; path: string }): FileEntry {
  return {
    isDir: false,
    isSymlink: false,
    isHidden: false,
    isReadonly: false,
    size: 1024,
    modifiedMs: 1_700_000_000_000,
    createdMs: 1_700_000_000_000,
    extension: "",
    kind: "file",
    ...overrides,
  };
}

function makeListing(path: string, entries: FileEntry[], parentPath: string | null = null): DirectoryListing {
  return {
    path,
    parentPath,
    entries,
    totalFiles: entries.filter((e) => !e.isDir).length,
    totalDirs: entries.filter((e) => e.isDir).length,
    totalSize: entries.reduce((sum, e) => sum + e.size, 0),
    fromCache: false,
    elapsedMs: 3,
  };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("FilePane React integration tests", () => {
  const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
  const originalResizeObserver = globalThis.ResizeObserver;
  const originalOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
  const originalClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");

  beforeEach(() => {
    vi.clearAllMocks();
    // Provide non-zero container dimensions so @tanstack/react-virtual renders rows in happy-dom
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
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get: () => 600,
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 600,
    });
    globalThis.ResizeObserver = class {
      private cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
      }
      observe(target: Element) {
        this.cb(
          [
            {
              target,
              contentRect: {
                x: 0,
                y: 0,
                top: 0,
                left: 0,
                bottom: 600,
                right: 800,
                width: 800,
                height: 600,
                toJSON: () => ({}),
              } as DOMRectReadOnly,
              borderBoxSize: [{ blockSize: 600, inlineSize: 800 }],
              contentBoxSize: [{ blockSize: 600, inlineSize: 800 }],
              devicePixelContentBoxSize: [{ blockSize: 600, inlineSize: 800 }],
            },
          ],
          this as unknown as ResizeObserver
        );
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    useAppStore.getState().resetToFactoryDefaults();
    useAppStore.getState().setLanguage("en");
  });

  afterEach(() => {
    cleanup();
    Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    globalThis.ResizeObserver = originalResizeObserver;
    if (originalOffsetHeight) {
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", originalOffsetHeight);
    }
    if (originalClientHeight) {
      Object.defineProperty(HTMLElement.prototype, "clientHeight", originalClientHeight);
    }
  });

  it("restores parent cursor focus cleanly across async directory loading race (v0.7.1 regression)", async () => {
    const childListing = makeListing(
      "D:/Projects/App",
      [makeEntry({ name: "main.rs", path: "D:/Projects/App/main.rs", extension: "rs", kind: "code" })],
      "D:/Projects"
    );
    const parentListing = makeListing(
      "D:/Projects",
      [
        makeEntry({ name: "Alpha", path: "D:/Projects/Alpha", isDir: true, kind: "directory", size: 0 }),
        makeEntry({ name: "App", path: "D:/Projects/App", isDir: true, kind: "directory", size: 0 }),
        makeEntry({ name: "README.md", path: "D:/Projects/README.md", extension: "md", kind: "document" }),
      ],
      "D:/"
    );

    const deferredParent = createDeferred<DirectoryListing>();

    mockApiReadDirectory.mockImplementation((path: string) => {
      if (path === "D:/Projects/App") return Promise.resolve(childListing);
      if (path === "D:/Projects") return deferredParent.promise;
      return Promise.resolve(makeListing(path, []));
    });

    // Seed active tab inside child directory
    useAppStore.getState().initDefaultPaths("D:/Projects/App");

    render(
      <FilePane
        pane="left"
        inlineRenameTargetPath={null}
        onSetInlineRenameTarget={vi.fn()}
        onOpenContextMenu={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    // Wait for child directory to finish rendering
    expect(await screen.findByText("main.rs")).toBeInTheDocument();

    // Navigate up to parent while parent API response is still in flight
    act(() => {
      useAppStore.getState().navigateTab("left", "D:/Projects");
    });

    // Regression assertion: pendingFocusPath MUST NOT be cleared while stale child listing is still mounted
    const tabWhileLoading = useAppStore.getState().panes.left.tabs[0];
    expect(tabWhileLoading.pendingFocusPath).toBe("D:/Projects/App");

    // Now resolve the async parent directory listing
    await act(async () => {
      deferredParent.resolve(parentListing);
    });

    // Parent renders and exited subfolder "App" is automatically selected & pendingFocusPath cleared
    expect(await screen.findByText("Alpha")).toBeInTheDocument();
    await waitFor(() => {
      const updatedTab = useAppStore.getState().panes.left.tabs[0];
      expect(updatedTab.selectedPaths).toEqual(["D:/Projects/App"]);
      expect(updatedTab.lastSelectedPath).toBe("D:/Projects/App");
      expect(updatedTab.pendingFocusPath).toBeNull();
    });
  });

  it("ignores stale out-of-order directory responses when user navigates quickly", async () => {
    const slowA = createDeferred<DirectoryListing>();
    const fastB = makeListing("D:/DirB", [
      makeEntry({ name: "latest.txt", path: "D:/DirB/latest.txt", extension: "txt" }),
    ]);

    mockApiReadDirectory.mockImplementation((path: string) => {
      if (path === "D:/DirA") return slowA.promise;
      if (path === "D:/DirB") return Promise.resolve(fastB);
      return Promise.resolve(makeListing(path, []));
    });

    useAppStore.getState().initDefaultPaths("D:/DirA");

    render(
      <FilePane
        pane="left"
        inlineRenameTargetPath={null}
        onSetInlineRenameTarget={vi.fn()}
        onOpenContextMenu={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    // Navigate to DirB before DirA finishes loading
    act(() => {
      useAppStore.getState().navigateTab("left", "D:/DirB");
    });
    expect(await screen.findByText("latest.txt")).toBeInTheDocument();

    // Now resolve the stale DirA response — it must NOT overwrite DirB!
    await act(async () => {
      slowA.resolve(
        makeListing("D:/DirA", [
          makeEntry({ name: "stale.txt", path: "D:/DirA/stale.txt", extension: "txt" }),
        ])
      );
    });

    expect(screen.getByText("latest.txt")).toBeInTheDocument();
    expect(screen.queryByText("stale.txt")).not.toBeInTheDocument();
  });

  it("opens a new tab instead of mutating path when double-clicking a folder inside a locked tab", async () => {
    mockApiReadDirectory.mockImplementation((path: string) => {
      if (path === "D:/Workspace") {
        return Promise.resolve(
          makeListing("D:/Workspace", [
            makeEntry({ name: "SubFolder", path: "D:/Workspace/SubFolder", isDir: true, kind: "directory", size: 0 }),
          ])
        );
      }
      return Promise.resolve(
        makeListing("D:/Workspace/SubFolder", [
          makeEntry({ name: "inside.txt", path: "D:/Workspace/SubFolder/inside.txt", extension: "txt" }),
        ])
      );
    });

    useAppStore.getState().initDefaultPaths("D:/Workspace");
    const lockedTabId = useAppStore.getState().panes.left.activeTabId;
    useAppStore.getState().toggleTabLock("left", lockedTabId);

    render(
      <FilePane
        pane="left"
        inlineRenameTargetPath={null}
        onSetInlineRenameTarget={vi.fn()}
        onOpenContextMenu={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    const folderText = await screen.findByText("SubFolder");
    const row = folderText.closest("[data-file-row='true']")!;
    fireEvent.doubleClick(row);

    expect(await screen.findByText("inside.txt")).toBeInTheDocument();
    const tabs = useAppStore.getState().panes.left.tabs;
    expect(tabs).toHaveLength(2);
    expect(tabs[0].path).toBe("D:/Workspace");
    expect(tabs[0].locked).toBe(true);
    expect(tabs[1].path).toBe("D:/Workspace/SubFolder");
  });

  it("switches across all five view modes (details, compact, tiles, grid, largeGrid) via segmented switcher", async () => {
    mockApiReadDirectory.mockResolvedValue(
      makeListing("D:/Gallery", [
        makeEntry({ name: "banner.svg", path: "D:/Gallery/banner.svg", extension: "svg", kind: "image" }),
      ])
    );
    useAppStore.getState().initDefaultPaths("D:/Gallery");

    render(
      <FilePane
        pane="left"
        inlineRenameTargetPath={null}
        onSetInlineRenameTarget={vi.fn()}
        onOpenContextMenu={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    expect(await screen.findByText("banner.svg")).toBeInTheDocument();
    expect(useAppStore.getState().panes.left.tabs[0].viewMode).toBe("details");

    fireEvent.click(screen.getByTestId("view-mode-compact"));
    expect(useAppStore.getState().panes.left.tabs[0].viewMode).toBe("compact");
    expect(screen.getByTestId("file-view-compact")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("view-mode-tiles"));
    expect(useAppStore.getState().panes.left.tabs[0].viewMode).toBe("tiles");
    expect(screen.getByTestId("file-view-tiles")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("view-mode-grid"));
    expect(useAppStore.getState().panes.left.tabs[0].viewMode).toBe("grid");
    expect(screen.getByTestId("file-view-grid")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("view-mode-largeGrid"));
    expect(useAppStore.getState().panes.left.tabs[0].viewMode).toBe("largeGrid");
    expect(screen.getByTestId("file-view-largeGrid")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("view-mode-details"));
    expect(useAppStore.getState().panes.left.tabs[0].viewMode).toBe("details");
  });

  it("renders visible column resize handles that drag-resize and double-click reset", async () => {
    mockApiReadDirectory.mockResolvedValue(
      makeListing("D:/Docs", [
        makeEntry({ name: "report.pdf", path: "D:/Docs/report.pdf", extension: "pdf", kind: "document" }),
      ])
    );
    useAppStore.getState().initDefaultPaths("D:/Docs");

    const { container } = render(
      <FilePane
        pane="left"
        inlineRenameTargetPath={null}
        onSetInlineRenameTarget={vi.fn()}
        onOpenContextMenu={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    expect(await screen.findByText("report.pdf")).toBeInTheDocument();

    const nameSeparator = container.querySelector(
      "[data-col-resize='name']"
    ) as HTMLElement | null;
    expect(nameSeparator).not.toBeNull();
    expect(nameSeparator?.getAttribute("data-resizing")).toBe("false");
    expect(nameSeparator?.querySelector("span")).not.toBeNull();

    const initialWidth = useAppStore.getState().detailsColumnWidths.name;
    fireEvent.mouseDown(nameSeparator!, { clientX: 200 });
    expect(nameSeparator?.getAttribute("data-resizing")).toBe("true");

    fireEvent.mouseMove(window, { clientX: 280 });
    expect(useAppStore.getState().detailsColumnWidths.name).toBe(
      initialWidth + 80
    );

    fireEvent.mouseUp(window);
    expect(nameSeparator?.getAttribute("data-resizing")).toBe("false");

    fireEvent.doubleClick(nameSeparator!);
    expect(useAppStore.getState().detailsColumnWidths.name).toBe(initialWidth);
  });

  it("reorders Details columns by dragging column headers horizontally", async () => {
    mockApiReadDirectory.mockResolvedValue(
      makeListing("D:/Docs", [
        makeEntry({ name: "report.pdf", path: "D:/Docs/report.pdf", extension: "pdf", kind: "document" }),
      ])
    );
    useAppStore.getState().initDefaultPaths("D:/Docs");

    render(
      <FilePane
        pane="left"
        inlineRenameTargetPath={null}
        onSetInlineRenameTarget={vi.fn()}
        onOpenContextMenu={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    expect(await screen.findByText("report.pdf")).toBeInTheDocument();

    const nameHeader = screen.getByTestId("details-col-header-name");
    const sizeHeader = screen.getByTestId("details-col-header-size");
    const extHeader = screen.getByTestId("details-col-header-extension");
    const modHeader = screen.getByTestId("details-col-header-modifiedMs");

    vi.spyOn(nameHeader, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, right: 260, top: 0, bottom: 32, width: 260, height: 32, toJSON: () => ({}),
    });
    vi.spyOn(sizeHeader, "getBoundingClientRect").mockReturnValue({
      x: 260, y: 0, left: 260, right: 348, top: 0, bottom: 32, width: 88, height: 32, toJSON: () => ({}),
    });
    vi.spyOn(extHeader, "getBoundingClientRect").mockReturnValue({
      x: 348, y: 0, left: 348, right: 420, top: 0, bottom: 32, width: 72, height: 32, toJSON: () => ({}),
    });
    vi.spyOn(modHeader, "getBoundingClientRect").mockReturnValue({
      x: 420, y: 0, left: 420, right: 568, top: 0, bottom: 32, width: 148, height: 32, toJSON: () => ({}),
    });

    fireEvent.mouseDown(modHeader, { button: 0, clientX: 460 });
    fireEvent.mouseMove(window, { clientX: 300 });
    fireEvent.mouseUp(window);

    expect(useAppStore.getState().detailsColumnOrder).toEqual([
      "name",
      "modifiedMs",
      "size",
      "extension",
    ]);
  });
});
