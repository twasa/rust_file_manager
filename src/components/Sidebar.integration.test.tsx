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
});
