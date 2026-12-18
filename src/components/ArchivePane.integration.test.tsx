// @vitest-environment happy-dom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { useAppStore } from "../store/useAppStore";
import { ArchivePane } from "./ArchivePane";
import { Sidebar } from "./Sidebar";
import type { DirectoryListing, FileEntry, SystemLocations } from "../types";

vi.mock("../api", () => ({
  apiReadDirectory: vi.fn(),
  apiSaveConfigFile: vi.fn().mockResolvedValue(""),
  apiOpenItem: vi.fn().mockResolvedValue(undefined),
}));

import { apiOpenItem, apiReadDirectory } from "../api";
const mockReadDirectory = vi.mocked(apiReadDirectory);
const mockOpenItem = vi.mocked(apiOpenItem);

const makeEntry = (
  name: string,
  path: string,
  isDir: boolean,
  kind: FileEntry["kind"] = isDir ? "directory" : "image",
  extension = isDir ? "" : "jpg"
): FileEntry => ({
  name,
  path,
  isDir,
  isSymlink: false,
  isHidden: false,
  isReadonly: false,
  size: isDir ? 0 : 1024,
  modifiedMs: Date.now(),
  createdMs: Date.now(),
  extension,
  kind,
});

const systemLocations: SystemLocations = {
  osPlatform: "windows",
  homeDir: "C:/Users/tester",
  specialLocations: [
    { id: "downloads", label: "Downloads", path: "C:/Users/tester/Downloads", icon: "download" },
  ],
  volumes: [
    {
      name: "D: (Local Disk)",
      mountPoint: "D:/",
      fileSystem: "NTFS",
      totalSpace: 1000,
      availableSpace: 500,
      isRemovable: false,
    },
  ],
};

describe("ArchivePane integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.getState().resetToFactoryDefaults("D:/comics");
  });

  afterEach(() => {
    cleanup();
  });

  it("lists archive entries, enters inner folder, navigates up, and closes at root without breaking Sidebar navigation", async () => {
    const rootListing: DirectoryListing = {
      path: "D:/comics/vol1.cbz::",
      parentPath: null,
      entries: [
        makeEntry("ch01", "D:/comics/vol1.cbz::ch01", true),
        makeEntry("cover.jpg", "D:/comics/vol1.cbz::cover.jpg", false),
      ],
      totalFiles: 1,
      totalDirs: 1,
      totalSize: 1024,
      fromCache: false,
      elapsedMs: 2,
    };
    const ch01Listing: DirectoryListing = {
      path: "D:/comics/vol1.cbz::ch01",
      parentPath: "D:/comics/vol1.cbz::",
      entries: [
        makeEntry("001.jpg", "D:/comics/vol1.cbz::ch01/001.jpg", false),
      ],
      totalFiles: 1,
      totalDirs: 0,
      totalSize: 1024,
      fromCache: false,
      elapsedMs: 2,
    };

    mockReadDirectory.mockImplementation(async (p) =>
      p === "D:/comics/vol1.cbz::ch01" ? ch01Listing : rootListing
    );

    useAppStore.getState().openArchiveInspector("D:/comics/vol1.cbz");

    const onEntriesLoaded = vi.fn();
    render(
      <div>
        <Sidebar
          systemLocations={systemLocations}
          onDropFilesToDir={vi.fn()}
        />
        <ArchivePane onEntriesLoaded={onEntriesLoaded} />
      </div>
    );

    await waitFor(() => {
      expect(screen.getByText("cover.jpg")).toBeTruthy();
      expect(screen.getByText("ch01")).toBeTruthy();
    });

    // Click image selects it inside archiveInspector
    fireEvent.click(screen.getByText("cover.jpg"));
    expect(useAppStore.getState().archiveInspector?.selectedEntryPath).toBe(
      "D:/comics/vol1.cbz::cover.jpg"
    );

    // Double-click folder enters ch01
    fireEvent.doubleClick(screen.getByText("ch01"));
    await waitFor(() => {
      expect(screen.getByText("001.jpg")).toBeTruthy();
    });
    expect(useAppStore.getState().archiveInspector?.currentPath).toBe(
      "D:/comics/vol1.cbz::ch01"
    );

    // Click Parent Directory inside ch01 returns to archive root
    const upBtn = screen.getByTestId("archive-pane-up");
    fireEvent.click(upBtn);
    await waitFor(() => {
      expect(useAppStore.getState().archiveInspector?.currentPath).toBe(
        "D:/comics/vol1.cbz::"
      );
    });

    // Click Parent Directory at archive root closes ArchivePane
    fireEvent.click(upBtn);
    expect(useAppStore.getState().archiveInspector).toBeNull();
    expect(useAppStore.getState().activePane).toBe("left");

    // Regression check: clicking Sidebar Quick Access MUST navigate the main pane immediately
    fireEvent.click(screen.getByText("Downloads"));
    const mainTab = useAppStore.getState().panes.left.tabs[0];
    expect(mainTab.path).toBe("C:/Users/tester/Downloads");
  });

  it("prompts for password on encrypted archive, handles wrong password, and unlocks on correct password", async () => {
    useAppStore.getState().setLanguage("en");
    const unlockedListing: DirectoryListing = {
      path: "D:/comics/locked.7z::",
      parentPath: null,
      entries: [makeEntry("secret.png", "D:/comics/locked.7z::secret.png", false, "image", "png")],
      totalFiles: 1,
      totalDirs: 0,
      totalSize: 2048,
      fromCache: false,
      elapsedMs: 3,
    };

    mockReadDirectory.mockImplementation(async (_p, _force, password) => {
      if (!password) {
        throw new Error("ARCHIVE_PASSWORD_REQUIRED: Archive is password-protected");
      }
      if (password !== "open-sesame") {
        throw new Error("ARCHIVE_INVALID_PASSWORD: Incorrect archive password");
      }
      return unlockedListing;
    });

    useAppStore.getState().openArchiveInspector("D:/comics/locked.7z");
    render(<ArchivePane onEntriesLoaded={vi.fn()} />);

    const input = await screen.findByTestId("archive-password-input");
    fireEvent.change(input, { target: { value: "wrong" } });
    fireEvent.submit(screen.getByTestId("archive-password-form"));

    expect(
      await screen.findByText("Incorrect password. Please try again.")
    ).toBeTruthy();

    fireEvent.change(screen.getByTestId("archive-password-input"), {
      target: { value: "open-sesame" },
    });
    fireEvent.submit(screen.getByTestId("archive-password-form"));

    await waitFor(() => {
      expect(screen.getByText("secret.png")).toBeTruthy();
    });
  });

  it("supports PageDown and PageUp keyboard navigation alongside ArrowUp/ArrowDown", async () => {
    const entries = Array.from({ length: 25 }, (_, idx) => {
      const num = String(idx + 1).padStart(3, "0");
      return makeEntry(`${num}.jpg`, `D:/comics/long.cbz::${num}.jpg`, false);
    });
    mockReadDirectory.mockResolvedValue({
      path: "D:/comics/long.cbz::",
      parentPath: null,
      entries,
      totalFiles: entries.length,
      totalDirs: 0,
      totalSize: entries.length * 1024,
      fromCache: false,
      elapsedMs: 2,
    });

    useAppStore.getState().openArchiveInspector("D:/comics/long.cbz");
    render(<ArchivePane onEntriesLoaded={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("001.jpg")).toBeTruthy();
    });

    const pane = screen.getByTestId("archive-pane");

    // ArrowDown selects first entry when nothing is selected
    fireEvent.keyDown(pane, { key: "ArrowDown" });
    expect(useAppStore.getState().archiveInspector?.selectedEntryPath).toBe(
      "D:/comics/long.cbz::001.jpg"
    );

    // PageDown jumps by pageSize (default 10 when clientHeight is 0 in happy-dom)
    fireEvent.keyDown(pane, { key: "PageDown" });
    expect(useAppStore.getState().archiveInspector?.selectedEntryPath).toBe(
      "D:/comics/long.cbz::011.jpg"
    );

    fireEvent.keyDown(pane, { key: "PageDown" });
    expect(useAppStore.getState().archiveInspector?.selectedEntryPath).toBe(
      "D:/comics/long.cbz::021.jpg"
    );

    // Clamps to last entry
    fireEvent.keyDown(pane, { key: "PageDown" });
    expect(useAppStore.getState().archiveInspector?.selectedEntryPath).toBe(
      "D:/comics/long.cbz::025.jpg"
    );

    // PageUp jumps back by pageSize
    fireEvent.keyDown(pane, { key: "PageUp" });
    expect(useAppStore.getState().archiveInspector?.selectedEntryPath).toBe(
      "D:/comics/long.cbz::015.jpg"
    );

    fireEvent.keyDown(pane, { key: "PageUp" });
    expect(useAppStore.getState().archiveInspector?.selectedEntryPath).toBe(
      "D:/comics/long.cbz::005.jpg"
    );

    // Clamps to first entry
    fireEvent.keyDown(pane, { key: "PageUp" });
    expect(useAppStore.getState().archiveInspector?.selectedEntryPath).toBe(
      "D:/comics/long.cbz::001.jpg"
    );
  });

  it("opens non-directory archive entry with system default app on double-click and Enter", async () => {
    const fileEntry = makeEntry("manual.pdf", "D:/comics/docs.zip::manual.pdf", false, "document", "pdf");
    mockReadDirectory.mockResolvedValue({
      path: "D:/comics/docs.zip::",
      parentPath: null,
      entries: [fileEntry],
      totalFiles: 1,
      totalDirs: 0,
      totalSize: 1024,
      fromCache: false,
      elapsedMs: 2,
    });

    useAppStore.getState().openArchiveInspector("D:/comics/docs.zip");
    render(<ArchivePane onEntriesLoaded={vi.fn()} />);

    const rowText = await screen.findByText("manual.pdf");
    fireEvent.doubleClick(rowText);
    await waitFor(() => {
      expect(mockOpenItem).toHaveBeenCalledWith("D:/comics/docs.zip::manual.pdf");
    });

    mockOpenItem.mockClear();
    const pane = screen.getByTestId("archive-pane");
    fireEvent.click(rowText);
    fireEvent.keyDown(pane, { key: "Enter" });
    await waitFor(() => {
      expect(mockOpenItem).toHaveBeenCalledWith("D:/comics/docs.zip::manual.pdf");
    });
  });
});
