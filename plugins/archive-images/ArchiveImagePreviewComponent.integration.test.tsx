// @vitest-environment happy-dom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import type { FileEntry } from "../../src/types";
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

const createArchiveEntry = (name = "comic.cbz"): FileEntry => ({
  name,
  path: `/test/${name}`,
  isDir: false,
  isSymlink: false,
  isHidden: false,
  isReadonly: false,
  size: 120 * 1024 * 1024,
  modifiedMs: Date.now(),
  createdMs: Date.now(),
  extension: name.split(".").pop() || "cbz",
  kind: "archive",
});

describe("ArchiveImagePreviewComponent integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows file list pane automatically without loading images until clicked, then previews and navigates", async () => {
    mockList.mockResolvedValue({
      archivePath: "/test/comic.cbz",
      format: "zip",
      totalEntries: 3,
      images: [
        {
          entryPath: "ch1/page1.png",
          name: "page1.png",
          size: 1024,
          extension: "png",
          mimeType: "image/png",
        },
        {
          entryPath: "ch1/page2.jpg",
          name: "page2.jpg",
          size: 2048,
          extension: "jpg",
          mimeType: "image/jpeg",
        },
      ],
    });
    mockRead.mockImplementation(async (_archive, entryPath) => ({
      archivePath: "/test/comic.cbz",
      entryPath,
      name: entryPath.split("/").pop() || entryPath,
      mimeType: entryPath.endsWith(".png") ? "image/png" : "image/jpeg",
      size: 1024,
      dataBase64: "AAAA",
    }));

    const onNotify = vi.fn();
    render(
      <ArchiveImagePreviewComponent
        entry={createArchiveEntry()}
        previewData={null}
        onNotify={onNotify}
      />
    );

    // File list pane renders automatically; no image is read until user clicks
    await waitFor(() => {
      expect(screen.getByText("page1.png")).toBeTruthy();
      expect(screen.getByText("page2.jpg")).toBeTruthy();
      expect(
        screen.getByText(/Select an image file above to preview/i)
      ).toBeTruthy();
    });
    expect(mockRead).not.toHaveBeenCalled();

    // Clicking first file loads and previews it
    fireEvent.click(screen.getByText("page1.png"));
    await waitFor(() => {
      expect(screen.getByText("1 / 2")).toBeTruthy();
      expect(screen.getByAltText("page1.png")).toBeTruthy();
    });
    expect(mockRead).toHaveBeenCalledTimes(1);

    // Navigate to next image
    const nextBtn = screen.getByRole("button", { name: /next image/i });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(screen.getByText("2 / 2")).toBeTruthy();
      expect(screen.getByAltText("page2.jpg")).toBeTruthy();
    });
  });

  it("renders empty state when archive has no previewable images", async () => {
    mockList.mockResolvedValue({
      archivePath: "/test/docs.7z",
      format: "7z",
      totalEntries: 4,
      images: [],
    });

    render(
      <ArchiveImagePreviewComponent
        entry={createArchiveEntry("docs.7z")}
        previewData={null}
        onNotify={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(
        screen.getByText(/No previewable images in this archive/i)
      ).toBeTruthy();
    });
  });

  it("renders error state when archive listing fails", async () => {
    mockList.mockRejectedValue(new Error("Corrupted rar header"));

    render(
      <ArchiveImagePreviewComponent
        entry={createArchiveEntry("broken.rar")}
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
