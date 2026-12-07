// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";
import { PreviewPanel } from "./PreviewPanel";
import { useAppStore } from "../store/useAppStore";
import { INITIAL_TEXT_PREVIEW_BYTES } from "../utils/previewPolicy";
import * as api from "../api";
import type { FileEntry } from "../types";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  convertFileSrc: (p: string) => `asset://localhost/${p}`,
}));

const createEntry = (
  name: string,
  extension: string,
  kind: FileEntry["kind"],
  size: number
): FileEntry => ({
  name,
  path: `/test/${name}`,
  isDir: false,
  isSymlink: false,
  isHidden: false,
  isReadonly: false,
  size,
  modifiedMs: 1_700_000_000_000,
  createdMs: 1_700_000_000_000,
  extension,
  kind,
});

describe("PreviewPanel Extension Gating & Chunked Loading", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAppStore.getState().resetAllSettings();
    useAppStore.getState().setLanguage("en");
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("does NOT call apiReadFilePreview for an 11MB .efu file, and loads only 64 KB when manual preview is clicked", async () => {
    const readPreviewSpy = vi
      .spyOn(api, "apiReadFilePreview")
      .mockResolvedValue({
        path: "/test/everything.efu",
        name: "everything.efu",
        kind: "file",
        size: 11 * 1024 * 1024,
        modifiedMs: 1_700_000_000_000,
        isBinary: false,
        textPreview: "Filename,Size\nC:/a.txt,123\n",
        totalLines: 2,
        dirItemCount: null,
        hasMore: true,
        loadedBytes: INITIAL_TEXT_PREVIEW_BYTES,
      });

    const efu = createEntry("everything.efu", "efu", "file", 11 * 1024 * 1024);
    const onNotify = vi.fn();

    render(
      <PreviewPanel
        selectedEntries={[efu]}
        currentDirPath="/test"
        onNotify={onNotify}
      />
    );

    // Metadata renders immediately and unlisted notice appears with ZERO backend reads
    expect(screen.getByText("everything.efu")).toBeTruthy();
    expect(
      screen.getByText("Auto-preview is not enabled for .efu files")
    ).toBeTruthy();
    await new Promise((r) => setTimeout(r, 150));
    expect(readPreviewSpy).not.toHaveBeenCalled();

    // Clicking manual plain-text preview fetches strictly 64 KB
    fireEvent.click(screen.getByText("Preview as Plain Text (first 64 KB)"));

    await waitFor(() => {
      expect(readPreviewSpy).toHaveBeenCalledTimes(1);
    });
    expect(readPreviewSpy).toHaveBeenCalledWith(
      "/test/everything.efu",
      INITIAL_TEXT_PREVIEW_BYTES
    );

    await waitFor(() => {
      expect(screen.getByText("Filename,Size")).toBeTruthy();
      expect(screen.getByText("Load next 64 KB")).toBeTruthy();
    });
  });

  it("detects binary files cleanly when manually previewing an unlisted binary file", async () => {
    vi.spyOn(api, "apiReadFilePreview").mockResolvedValue({
      path: "/test/app.bin",
      name: "app.bin",
      kind: "executable",
      size: 2048,
      modifiedMs: 1_700_000_000_000,
      isBinary: true,
      textPreview: null,
      totalLines: null,
      dirItemCount: null,
      hasMore: false,
      loadedBytes: 2048,
    });

    const bin = createEntry("app.bin", "bin", "executable", 2048);
    render(
      <PreviewPanel
        selectedEntries={[bin]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText("Preview as Plain Text (first 64 KB)"));

    await waitFor(() => {
      expect(screen.getByText("Binary file detected")).toBeTruthy();
    });
  });

  it("skips backend reads for excluded extensions and supports removing from exclusions", async () => {
    useAppStore.getState().addPreviewExcludedExtension("csv");
    const readPreviewSpy = vi.spyOn(api, "apiReadFilePreview");
    const csv = createEntry("big.csv", "csv", "document", 1024);

    render(
      <PreviewPanel
        selectedEntries={[csv]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    expect(
      screen.getByText("Auto-preview is excluded for .csv files")
    ).toBeTruthy();
    await new Promise((r) => setTimeout(r, 150));
    expect(readPreviewSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Remove .csv from exclusions"));
    expect(useAppStore.getState().previewExcludedExtensions).toEqual([]);
  });

  it("gates oversized allowed text files before I/O and force-loads only 64 KB", async () => {
    const readPreviewSpy = vi
      .spyOn(api, "apiReadFilePreview")
      .mockResolvedValue({
        path: "/test/server.log",
        name: "server.log",
        kind: "document",
        size: 12 * 1024 * 1024,
        modifiedMs: 1_700_000_000_000,
        isBinary: false,
        textPreview: "[INFO] boot ok\n",
        totalLines: 1,
        dirItemCount: null,
        hasMore: true,
        loadedBytes: INITIAL_TEXT_PREVIEW_BYTES,
      });

    const logFile = createEntry("server.log", "log", "document", 12 * 1024 * 1024);
    render(
      <PreviewPanel
        selectedEntries={[logFile]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    await new Promise((r) => setTimeout(r, 150));
    expect(readPreviewSpy).not.toHaveBeenCalled();
    expect(screen.getByText("Force Load Preview")).toBeTruthy();

    fireEvent.click(screen.getByText("Force Load Preview"));
    await waitFor(() => {
      expect(readPreviewSpy).toHaveBeenCalledWith(
        "/test/server.log",
        INITIAL_TEXT_PREVIEW_BYTES
      );
    });
  });

  it("skips apiReadFilePreview completely for image plugins", async () => {
    const readPreviewSpy = vi.spyOn(api, "apiReadFilePreview");
    const img = createEntry("photo.png", "png", "image", 1024 * 1024);

    render(
      <PreviewPanel
        selectedEntries={[img]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    await new Promise((r) => setTimeout(r, 150));
    expect(readPreviewSpy).not.toHaveBeenCalled();
  });

  it("debounces rapid selection changes so only the final text file is read", async () => {
    vi.useFakeTimers();
    const readPreviewSpy = vi
      .spyOn(api, "apiReadFilePreview")
      .mockResolvedValue({
        path: "/test/second.txt",
        name: "second.txt",
        kind: "document",
        size: 100,
        modifiedMs: 1_700_000_000_000,
        isBinary: false,
        textPreview: "hello",
        totalLines: 1,
        dirItemCount: null,
        hasMore: false,
        loadedBytes: 5,
      });

    const first = createEntry("first.txt", "txt", "document", 100);
    const second = createEntry("second.txt", "txt", "document", 100);

    const { rerender } = render(
      <PreviewPanel
        selectedEntries={[first]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(readPreviewSpy).not.toHaveBeenCalled();

    rerender(
      <PreviewPanel
        selectedEntries={[second]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(readPreviewSpy).toHaveBeenCalledTimes(1);
    expect(readPreviewSpy).toHaveBeenCalledWith(
      "/test/second.txt",
      INITIAL_TEXT_PREVIEW_BYTES
    );
  });
});
