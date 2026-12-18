// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";
import { PreviewPanel, clearPreparedArchiveUrlCache } from "./PreviewPanel";
import { useAppStore } from "../store/useAppStore";
import { INITIAL_TEXT_PREVIEW_BYTES } from "../utils/previewPolicy";
import { applyExternalPluginScanResult } from "../plugins/externalHost";
import { EXTERNAL_PLUGIN_PROTOCOL } from "../plugins/ExternalPluginFrame";
import * as api from "../api";
import type { FileEntry, PreparedArchivePreview } from "../types";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  convertFileSrc: (p: string) => `asset://localhost/${p}`,
}));

const createEntry = (
  name: string,
  extension: string,
  kind: FileEntry["kind"],
  size: number,
  pathOverride?: string
): FileEntry => ({
  name,
  path: pathOverride ?? `/test/${name}`,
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
    clearPreparedArchiveUrlCache();
    applyExternalPluginScanResult({ pluginsDir: "", plugins: [], errors: [] });
    useAppStore.getState().resetAllSettings();
    useAppStore.getState().setLanguage("en");
  });

  afterEach(() => {
    applyExternalPluginScanResult({ pluginsDir: "", plugins: [], errors: [] });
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

describe("PreviewPanel Universal Archive Preview", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearPreparedArchiveUrlCache();
    applyExternalPluginScanResult({ pluginsDir: "", plugins: [], errors: [] });
    useAppStore.getState().resetAllSettings();
    useAppStore.getState().setLanguage("en");
  });

  afterEach(() => {
    applyExternalPluginScanResult({ pluginsDir: "", plugins: [], errors: [] });
    cleanup();
  });

  it("streams archive images via apiPrepareArchivePreview and preserves fullscreen dialog during uncached ArrowUp navigation", async () => {
    let resolvePrev!: (val: PreparedArchivePreview) => void;
    const prevPromise = new Promise<PreparedArchivePreview>((res) => {
      resolvePrev = res;
    });

    const prepSpy = vi
      .spyOn(api, "apiPrepareArchivePreview")
      .mockResolvedValueOnce({
        token: "tok-2",
        url: "http://rfm-archive.localhost/tok-2",
        mimeType: "image/png",
        size: 2048,
      })
      .mockReturnValueOnce(prevPromise);

    const onNavigate = vi.fn();
    const img2 = createEntry(
      "page2.png",
      "png",
      "image",
      2048,
      "/test/comic.cbz::page2.png"
    );
    const img1 = createEntry(
      "page1.png",
      "png",
      "image",
      2048,
      "/test/comic.cbz::page1.png"
    );

    const { rerender } = render(
      <PreviewPanel
        selectedEntries={[img2]}
        currentDirPath="/test"
        onNotify={vi.fn()}
        onNavigatePreview={onNavigate}
      />
    );

    await waitFor(() => {
      const el = screen.getByAltText("page2.png") as HTMLImageElement;
      expect(el.src).toBe("http://rfm-archive.localhost/tok-2");
    });
    expect(prepSpy).toHaveBeenCalledWith(
      "/test/comic.cbz",
      "page2.png",
      5 * 1024 * 1024,
      undefined
    );

    // Open fullscreen lightbox and verify solid opaque black backdrop
    fireEvent.click(screen.getByRole("button", { name: /fullscreen/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("bg-black");
    expect(dialog.className).not.toContain("bg-black/");

    // Switch to uncached image while holding ArrowUp
    rerender(
      <PreviewPanel
        selectedEntries={[img1]}
        currentDirPath="/test"
        onNotify={vi.fn()}
        onNavigatePreview={onNavigate}
      />
    );

    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowUp", repeat: true });
    expect(onNavigate).toHaveBeenCalledWith(-1);

    resolvePrev({
      token: "tok-1",
      url: "http://rfm-archive.localhost/tok-1",
      mimeType: "image/png",
      size: 2048,
    });

    await waitFor(() => {
      const imgs = screen.getAllByAltText("page1.png") as HTMLImageElement[];
      expect(imgs.length).toBe(2);
      expect(
        imgs.every((img) => img.src === "http://rfm-archive.localhost/tok-1")
      ).toBe(true);
    });
  });

  it("previews archive PDFs and prompts for password when encrypted", async () => {
    const pdfBytes = new TextEncoder().encode("%PDF-1.7\nbody").buffer;
    const createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:http://localhost/mock-pdf");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const prepSpy = vi
      .spyOn(api, "apiPrepareArchivePreview")
      .mockRejectedValueOnce(
        new Error("ARCHIVE_PASSWORD_REQUIRED: ZIP entry is encrypted")
      )
      .mockResolvedValueOnce({
        token: "tok-pdf",
        url: "http://rfm-archive.localhost/tok-pdf",
        mimeType: "application/pdf",
        size: 4096,
      });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => pdfBytes,
    } as Response);

    const pdfEntry = createEntry(
      "manual.pdf",
      "pdf",
      "document",
      4096,
      "/test/secret.zip::docs/manual.pdf"
    );

    render(
      <PreviewPanel
        selectedEntries={[pdfEntry]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    // Encrypted entry displays password prompt
    const pwInput = await screen.findByPlaceholderText(/Enter archive password/i);
    fireEvent.change(pwInput, { target: { value: "open-sesame" } });
    fireEvent.submit(pwInput.closest("form")!);

    await waitFor(() => {
      expect(prepSpy).toHaveBeenLastCalledWith(
        "/test/secret.zip",
        "docs/manual.pdf",
        5 * 1024 * 1024,
        "open-sesame"
      );
      expect(fetchSpy).toHaveBeenCalledWith(
        "http://rfm-archive.localhost/tok-pdf"
      );
      const iframe = screen.getByTitle("manual.pdf") as HTMLIFrameElement;
      expect(iframe.src).toContain("blob:http://localhost/mock-pdf");
    });
    expect(createObjectUrlSpy).toHaveBeenCalled();
  });

  it("previews archive video and audio via builtin.media using rfm-archive URL", async () => {
    const prepSpy = vi
      .spyOn(api, "apiPrepareArchivePreview")
      .mockResolvedValueOnce({
        token: "tok-mp4",
        url: "http://rfm-archive.localhost/tok-mp4",
        mimeType: "video/mp4",
        size: 8192,
      })
      .mockResolvedValueOnce({
        token: "tok-mp3",
        url: "http://rfm-archive.localhost/tok-mp3",
        mimeType: "audio/mpeg",
        size: 2048,
      });

    const videoEntry = createEntry(
      "clip.mp4",
      "mp4",
      "video",
      8192,
      "/test/media.zip::clip.mp4"
    );
    const audioEntry = createEntry(
      "song.mp3",
      "mp3",
      "audio",
      2048,
      "/test/media.zip::song.mp3"
    );

    const { rerender, container } = render(
      <PreviewPanel
        selectedEntries={[videoEntry]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    await waitFor(() => {
      const video = container.querySelector("video") as HTMLVideoElement | null;
      expect(video).toBeTruthy();
      expect(video?.getAttribute("src")).toBe(
        "http://rfm-archive.localhost/tok-mp4"
      );
    });

    rerender(
      <PreviewPanel
        selectedEntries={[audioEntry]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    await waitFor(() => {
      const audio = container.querySelector("audio") as HTMLAudioElement | null;
      expect(audio).toBeTruthy();
      expect(audio?.getAttribute("src")).toBe(
        "http://rfm-archive.localhost/tok-mp3"
      );
    });
    expect(prepSpy).toHaveBeenCalledTimes(2);
  });

  it("previews archive source code and retries with password when unlocked", async () => {
    const readSpy = vi
      .spyOn(api, "apiReadFilePreview")
      .mockRejectedValueOnce(
        new Error("ARCHIVE_PASSWORD_REQUIRED: ZIP entry is encrypted")
      )
      .mockResolvedValueOnce({
        path: "/test/src.zip::src/main.rs",
        name: "main.rs",
        kind: "code",
        size: 24,
        modifiedMs: 1_700_000_000_000,
        isBinary: false,
        textPreview: 'fn main() { println!("hi"); }',
        totalLines: 1,
        dirItemCount: null,
        hasMore: false,
        loadedBytes: 24,
      });

    const codeEntry = createEntry(
      "main.rs",
      "rs",
      "code",
      24,
      "/test/src.zip::src/main.rs"
    );

    render(
      <PreviewPanel
        selectedEntries={[codeEntry]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    const pwInput = await screen.findByPlaceholderText(/Enter archive password/i);
    fireEvent.change(pwInput, { target: { value: "rust-pw" } });
    fireEvent.submit(pwInput.closest("form")!);

    await waitFor(() => {
      expect(readSpy).toHaveBeenLastCalledWith(
        "/test/src.zip::src/main.rs",
        INITIAL_TEXT_PREVIEW_BYTES,
        "rust-pw"
      );
      expect(screen.getByText(/println!/i)).toBeTruthy();
    });
  });

  it("previews archive entries using installed external plugins via rfm-archive URL", async () => {
    applyExternalPluginScanResult({
      pluginsDir: "/plugins",
      plugins: [
        {
          id: "rfm.preview.office",
          name: "Office Previewer",
          version: "1.0.0",
          description: "Office viewer",
          author: "Community",
          category: "viewer",
          apiVersion: 1,
          entry: "index.html",
          entryUrl: "rfm-plugin://localhost/rfm.preview.office/index.html",
          extensions: [".docx"],
          defaultEnabled: true,
          bypassSizeLimit: false,
          maxFileSizeBytes: 10 * 1024 * 1024,
          rootDir: "/plugins/rfm.preview.office",
        },
      ],
      errors: [],
    });

    vi.spyOn(api, "apiPrepareArchivePreview").mockResolvedValue({
      token: "tok-docx",
      url: "http://rfm-archive.localhost/tok-docx",
      mimeType: "application/octet-stream",
      size: 2048,
    });

    const sampleBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => sampleBytes,
    } as Response);

    const docxEntry = createEntry(
      "report.docx",
      "docx",
      "document",
      2048,
      "/test/docs.zip::reports/report.docx"
    );

    render(
      <PreviewPanel
        selectedEntries={[docxEntry]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    const iframe = await screen.findByTestId("external-plugin-iframe");
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "http://rfm-archive.localhost/tok-docx"
      );
    });

    const postMessageMock = vi.fn();
    const fakeContentWindow = { postMessage: postMessageMock } as unknown as Window;
    Object.defineProperty(iframe, "contentWindow", {
      value: fakeContentWindow,
      configurable: true,
    });

    window.dispatchEvent(
      new MessageEvent("message", {
        source: fakeContentWindow,
        data: { protocol: EXTERNAL_PLUGIN_PROTOCOL, type: "ready" },
      })
    );

    await waitFor(() => {
      expect(postMessageMock).toHaveBeenCalledTimes(1);
    });
    expect(postMessageMock.mock.calls[0][0].file.name).toBe("report.docx");
  });

  it("gates oversized archive media/PDF by maxPreviewSizeBytes, supports Force Load Preview, and opens with system default", async () => {
    const prepSpy = vi
      .spyOn(api, "apiPrepareArchivePreview")
      .mockResolvedValue({
        token: "tok-big-mp4",
        url: "http://rfm-archive.localhost/tok-big-mp4",
        mimeType: "video/mp4",
        size: 12 * 1024 * 1024,
      });
    const openSpy = vi.spyOn(api, "apiOpenItem").mockResolvedValue(undefined);

    const bigVideo = createEntry(
      "movie.mp4",
      "mp4",
      "video",
      12 * 1024 * 1024,
      "/test/videos.zip::clips/movie.mp4"
    );

    const { container } = render(
      <PreviewPanel
        selectedEntries={[bigVideo]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    expect(screen.getByText("Force Load Preview")).toBeTruthy();
    expect(prepSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Open with Default App"));
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith("/test/videos.zip::clips/movie.mp4");
    });

    fireEvent.click(screen.getByText("Force Load Preview"));
    await waitFor(() => {
      expect(prepSpy).toHaveBeenCalledWith(
        "/test/videos.zip",
        "clips/movie.mp4",
        12 * 1024 * 1024,
        undefined
      );
      const video = container.querySelector("video");
      expect(video?.getAttribute("src")).toBe(
        "http://rfm-archive.localhost/tok-big-mp4"
      );
    });
  });

  it("enforces excludedExtensions and unlisted extension gating inside archives with system default open", async () => {
    useAppStore.getState().addPreviewExcludedExtension("png");
    const prepSpy = vi.spyOn(api, "apiPrepareArchivePreview");
    const readSpy = vi.spyOn(api, "apiReadFilePreview");
    const openSpy = vi.spyOn(api, "apiOpenItem").mockResolvedValue(undefined);

    const excludedImg = createEntry(
      "cover.png",
      "png",
      "image",
      1024,
      "/test/pack.zip::cover.png"
    );
    const unlistedEfu = createEntry(
      "index.efu",
      "efu",
      "file",
      2048,
      "/test/pack.zip::index.efu"
    );

    const { rerender } = render(
      <PreviewPanel
        selectedEntries={[excludedImg]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    expect(
      screen.getByText("Auto-preview is excluded for .png files")
    ).toBeTruthy();
    expect(prepSpy).not.toHaveBeenCalled();

    rerender(
      <PreviewPanel
        selectedEntries={[unlistedEfu]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    expect(
      screen.getByText("Auto-preview is not enabled for .efu files")
    ).toBeTruthy();
    expect(readSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Open with Default App"));
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith("/test/pack.zip::index.efu");
    });
  });

  it("shows Open with default app button on archive image/media preview failure", async () => {
    vi.spyOn(api, "apiPrepareArchivePreview").mockRejectedValue(
      new Error("Entry exceeds per-entry preview limit")
    );
    const openSpy = vi.spyOn(api, "apiOpenItem").mockResolvedValue(undefined);

    const imgEntry = createEntry(
      "corrupt.png",
      "png",
      "image",
      1024,
      "/test/bad.zip::corrupt.png"
    );

    render(
      <PreviewPanel
        selectedEntries={[imgEntry]}
        currentDirPath="/test"
        onNotify={vi.fn()}
      />
    );

    const openBtn = await screen.findByText("Open with default app");
    fireEvent.click(openBtn);
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith("/test/bad.zip::corrupt.png");
    });
  });
});
