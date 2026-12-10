// @vitest-environment happy-dom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import type { FileEntry } from "../../src/types";
import { useAppStore } from "../../src/store/useAppStore";
import { ArchiveImagePreviewComponent } from "./ArchiveImagePreviewComponent";

vi.mock("../../src/api", () => ({
  apiListArchiveImages: vi.fn(),
  apiReadArchiveImage: vi.fn(),
  apiOpenItem: vi.fn(),
}));

import {
  apiListArchiveImages,
  apiReadArchiveImage,
} from "../../src/api";

const mockList = vi.mocked(apiListArchiveImages);
const mockRead = vi.mocked(apiReadArchiveImage);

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
    useAppStore.getState().setDualPaneEnabled(false);
    useAppStore.getState().setActivePane("left");
  });

  afterEach(() => {
    cleanup();
  });

  it("renders full-size image preview and toggles fullscreen lightbox with Escape", async () => {
    mockRead.mockResolvedValue({
      archivePath: "/test/comic.cbz",
      entryPath: "ch1/page1.png",
      name: "page1.png",
      mimeType: "image/png",
      size: 2048,
      dataBase64: "AAAA",
    });

    render(
      <ArchiveImagePreviewComponent
        entry={createEntry(
          "page1.png",
          "/test/comic.cbz::ch1/page1.png",
          "png",
          "image"
        )}
        previewData={null}
        onNotify={vi.fn()}
      />
    );

    await waitFor(() => {
      const img = screen.getByAltText("page1.png") as HTMLImageElement;
      expect(img).toBeTruthy();
      expect(img.src).toBe("data:image/png;base64,AAAA");
    });
    expect(mockList).not.toHaveBeenCalled();
    expect(mockRead).toHaveBeenCalledWith("/test/comic.cbz", "ch1/page1.png");

    // Open fullscreen lightbox
    fireEvent.click(screen.getByRole("button", { name: /fullscreen/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    // Close with Escape
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("automatically opens archive file list in Dual Pane without Browse in Current Pane option", async () => {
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

    // Dual-Pane opens automatically while keeping focus in left pane
    await waitFor(() => {
      const state = useAppStore.getState();
      expect(state.dualPaneEnabled).toBe(true);
      expect(state.activePane).toBe("left");
      const rightActiveTab = state.panes.right.tabs.find(
        (t) => t.id === state.panes.right.activeTabId
      );
      expect(rightActiveTab?.path).toBe("/test/comic.7z::");
    });

    // Browse in Current Pane button is removed
    expect(screen.queryByText(/Browse in Current Pane/i)).toBeNull();

    // Clicking Focus Archive in Dual Pane focuses right pane
    fireEvent.click(screen.getByText(/Focus Archive in Dual Pane/i));
    expect(useAppStore.getState().activePane).toBe("right");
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
