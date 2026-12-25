// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import type { DirectoryListing, SystemLocations } from "./types";

type DragDropCallback = (event: {
  payload: {
    type: "drop" | "over" | "enter" | "leave";
    paths?: string[];
    position?: { x: number; y: number };
  };
}) => void;

interface PendingRegistration {
  cb: DragDropCallback;
  unlisten: ReturnType<typeof vi.fn>;
  resolve: (unlisten: () => void) => void;
}

const activeDragListeners = new Set<DragDropCallback>();
const pendingRegistrations: PendingRegistration[] = [];

const mockOnDragDropEvent = vi.fn((cb: DragDropCallback) => {
  const unlisten = vi.fn(() => {
    activeDragListeners.delete(cb);
  });
  return new Promise<() => void>((resolve) => {
    pendingRegistrations.push({
      cb,
      unlisten,
      resolve: (fn) => {
        activeDragListeners.add(cb);
        resolve(fn);
      },
    });
  });
});

vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({
    onDragDropEvent: mockOnDragDropEvent,
  }),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

const mockEnqueueTransfer = vi.fn().mockResolvedValue({});
const mockCheckTransferConflicts = vi.fn().mockResolvedValue([]);

vi.mock("./api", () => ({
  apiGetAppVersion: vi.fn().mockResolvedValue("0.20.0"),
  apiGetSystemLocations: vi.fn().mockResolvedValue({
    osPlatform: "windows",
    homeDir: "C:/Users/demo",
    specialLocations: [
      { id: "home", label: "Home", path: "C:/Users/demo", icon: "home" },
    ],
    volumes: [
      {
        name: "C: (Local Disk)",
        mountPoint: "C:/",
        fileSystem: "NTFS",
        totalSpace: 100 * 1024 ** 3,
        availableSpace: 50 * 1024 ** 3,
        isRemovable: false,
      },
      {
        name: "D: (Data)",
        mountPoint: "D:/",
        fileSystem: "NTFS",
        totalSpace: 100 * 1024 ** 3,
        availableSpace: 80 * 1024 ** 3,
        isRemovable: false,
      },
    ],
  } satisfies SystemLocations),
  apiReadDirectory: vi.fn().mockImplementation(
    async (path: string): Promise<DirectoryListing> => ({
      path,
      parentPath: null,
      entries: [],
      totalFiles: 0,
      totalDirs: 0,
      totalSize: 0,
      fromCache: false,
      elapsedMs: 1,
    })
  ),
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
  apiCheckTransferConflicts: (...args: unknown[]) =>
    mockCheckTransferConflicts(...args),
  apiEnqueueTransfer: (...args: unknown[]) => mockEnqueueTransfer(...args),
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
  apiListExternalPlugins: vi.fn().mockResolvedValue({
    pluginsDir: "C:/Users/demo/plugins",
    plugins: [],
    errors: [],
  }),
  isTauriRuntime: () => true,
}));

import { App } from "./App";
import { useAppStore } from "./store/useAppStore";

describe("Native drag-and-drop listener deduplication (duplicate copy regression)", () => {
  const originalResizeObserver = globalThis.ResizeObserver;
  const originalElementFromPoint = document.elementFromPoint;

  beforeEach(() => {
    vi.clearAllMocks();
    activeDragListeners.clear();
    pendingRegistrations.length = 0;

    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    const mockDropEl = {
      closest: (selector: string) =>
        selector === "[data-drop-folder-path]"
          ? { getAttribute: () => "D:/" }
          : null,
    } as unknown as Element;
    document.elementFromPoint = vi.fn(() => mockDropEl);

    useAppStore.getState().resetToFactoryDefaults();
    useAppStore.getState().setLanguage("en");
    useAppStore.getState().setConflictStrategy("rename");
  });

  afterEach(() => {
    cleanup();
    globalThis.ResizeObserver = originalResizeObserver;
    document.elementFromPoint = originalElementFromPoint;
  });

  it("enqueues only ONE transfer even if language/settings change or StrictMode remounts while onDragDropEvent is pending", async () => {
    // Wrap in StrictMode to reproduce dev/startup double-mount + async registration race
    render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );

    // Wait until at least one async onDragDropEvent registration has started
    await waitFor(() => {
      expect(pendingRegistrations.length).toBeGreaterThanOrEqual(1);
    });

    // Simulate settings.json loading and updating language & conflictStrategy while listener Promise is still pending
    act(() => {
      useAppStore.getState().setLanguage("zh-TW");
      useAppStore.getState().setConflictStrategy("overwrite");
    });

    // Resolve all pending onDragDropEvent registrations (including any stale ones from StrictMode/re-runs)
    await act(async () => {
      for (const reg of pendingRegistrations) {
        reg.resolve(reg.unlisten);
      }
      await Promise.resolve();
    });

    // Exactly ONE active drag-drop listener should remain!
    expect(activeDragListeners.size).toBe(1);

    // Emit a single native drop of a file/folder to D:/
    await act(async () => {
      for (const listener of Array.from(activeDragListeners)) {
        listener({
          payload: {
            type: "drop",
            paths: ["C:\\source\\folderA"],
            position: { x: 100, y: 100 },
          },
        });
      }
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockEnqueueTransfer).toHaveBeenCalledTimes(1);
    });
    expect(mockEnqueueTransfer).toHaveBeenCalledWith(
      "copy",
      ["C:/source/folderA"],
      "D:/",
      "overwrite"
    );
  });

  it("deduplicates back-to-back identical native drop events emitted within the burst window", async () => {
    render(<App />);

    await waitFor(() => {
      expect(pendingRegistrations.length).toBeGreaterThanOrEqual(1);
    });

    await act(async () => {
      for (const reg of pendingRegistrations) {
        reg.resolve(reg.unlisten);
      }
      await Promise.resolve();
    });

    // Simulate OS/WebView double-firing the exact same drop payload
    await act(async () => {
      for (const listener of Array.from(activeDragListeners)) {
        listener({
          payload: {
            type: "drop",
            paths: ["C:\\source\\doc.txt"],
            position: { x: 100, y: 100 },
          },
        });
        listener({
          payload: {
            type: "drop",
            paths: ["C:\\source\\doc.txt"],
            position: { x: 100, y: 100 },
          },
        });
      }
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockEnqueueTransfer).toHaveBeenCalledTimes(1);
    });
  });
});
