// @vitest-environment happy-dom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import type { FileEntry } from "../../src/types";
import { useAppStore } from "../../src/store/useAppStore";
import { ArchiveImagePreviewComponent } from "./ArchiveImagePreviewComponent";

vi.mock("../../src/api", () => ({
  apiListArchiveImages: vi.fn(),
  apiOpenItem: vi.fn(),
}));

import { apiListArchiveImages } from "../../src/api";

const mockList = vi.mocked(apiListArchiveImages);

const createEntry = (
  name: string,
  path: string,
  extension: string,
  kind: FileEntry["kind"]
): FileEntry => ({
  name,
  path,
  isDir: false,
  isSymlink: false,
  isHidden: false,
  isReadonly: false,
  size: 2048,
  modifiedMs: Date.now(),
  createdMs: Date.now(),
  extension,
  kind,
});

describe("ArchiveImagePreviewComponent integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.getState().resetToFactoryDefaults("D:/main");
  });

  afterEach(() => {
    cleanup();
  });

  it("opens archive file list in archiveInspector without overwriting main pane", async () => {
    mockList.mockResolvedValue({
      archivePath: "/test/comic.7z",
      format: "7z",
      totalEntries: 5,
      images: [
        {
          entryPath: "page1.png",
          name: "page1.png",
          size: 1024,
          extension: "png",
          mimeType: "image/png",
        },
      ],
    });

    render(
      <ArchiveImagePreviewComponent
        entry={createEntry("comic.7z", "/test/comic.7z", "7z", "archive")}
        previewData={null}
        onNotify={vi.fn()}
      />
    );

    await waitFor(() => {
      const state = useAppStore.getState();
      const leftActiveTab = state.panes.left.tabs.find(
        (t) => t.id === state.panes.left.activeTabId
      );
      expect(leftActiveTab?.path).toBe("D:/main");
      expect(state.archiveInspector?.archivePath).toBe("/test/comic.7z");
      expect(state.archiveInspector?.currentPath).toBe("/test/comic.7z::");
    });

    // No redundant Focus/Browse buttons in preview card
    expect(screen.queryByText(/Focus Archive in Dual Pane/i)).toBeNull();
    expect(screen.queryByText(/Browse in Current Pane/i)).toBeNull();

    // Closing archive inspector keeps main pane focused and prevents auto-reopen
    useAppStore.getState().closeArchiveInspector();
    expect(useAppStore.getState().archiveInspector).toBeNull();
    expect(useAppStore.getState().activePane).toBe("left");
  });

  it("renders error state when archive listing fails", async () => {
    mockList.mockRejectedValue(new Error("Corrupted rar header"));

    render(
      <ArchiveImagePreviewComponent
        entry={createEntry("broken.rar", "/test/broken.rar", "rar", "archive")}
        previewData={null}
        onNotify={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Unable to read archive contents/i)).toBeTruthy();
      expect(screen.getByText(/Corrupted rar header/i)).toBeTruthy();
    });
  });
});
