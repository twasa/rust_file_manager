import { describe, it, expect, beforeEach } from "vitest";
import {
  INITIAL_TEXT_PREVIEW_BYTES,
  evaluatePreviewPolicy,
  isBuiltinCodeOrTextEntry,
  normalizeExtension,
  normalizeExtensionList,
} from "./previewPolicy";
import { pluginRegistry } from "../plugins/registry";
import "../plugins/builtin";
import { useAppStore } from "../store/useAppStore";
import type { FileEntry } from "../types";

const createEntry = (
  name: string,
  extension: string,
  kind: FileEntry["kind"],
  size = 1024,
  isDir = false
): FileEntry => ({
  name,
  path: `/workspace/${name}`,
  isDir,
  isSymlink: false,
  isHidden: name.startsWith("."),
  isReadonly: false,
  size,
  modifiedMs: 1_700_000_000_000,
  createdMs: 1_700_000_000_000,
  extension,
  kind,
});

describe("previewPolicy normalization & gating", () => {
  beforeEach(() => {
    useAppStore.getState().resetAllSettings();
  });

  it("normalizes extensions and rejects invalid tokens", () => {
    expect(normalizeExtension(" .EFU ")).toBe("efu");
    expect(normalizeExtension("*.LOG")).toBe("log");
    expect(normalizeExtension("..tar.gz")).toBe("tar.gz");
    expect(normalizeExtension("   ")).toBe("");
    expect(normalizeExtension("bad/ext")).toBe("");
    expect(normalizeExtension("bad ext")).toBe("");

    expect(normalizeExtensionList(".efu, *.SRT; log\nEFU  invalid/path")).toEqual([
      "efu",
      "srt",
      "log",
    ]);
  });

  it("supports explicit text/code extensions and well-known extensionless files while rejecting binary docs & .efu", () => {
    expect(isBuiltinCodeOrTextEntry(createEntry("main.rs", "rs", "code"))).toBe(true);
    expect(isBuiltinCodeOrTextEntry(createEntry("app.log", "log", "document"))).toBe(true);
    expect(isBuiltinCodeOrTextEntry(createEntry("data.csv", "csv", "document"))).toBe(true);
    expect(isBuiltinCodeOrTextEntry(createEntry("Dockerfile", "", "file"))).toBe(true);
    expect(isBuiltinCodeOrTextEntry(createEntry("Makefile", "", "file"))).toBe(true);
    expect(isBuiltinCodeOrTextEntry(createEntry("LICENSE", "", "file"))).toBe(true);
    expect(isBuiltinCodeOrTextEntry(createEntry(".gitignore", "", "file"))).toBe(true);
    expect(isBuiltinCodeOrTextEntry(createEntry(".env", "", "file"))).toBe(true);

    // Must NOT match unknown text extensions or binary Office/PDF documents
    expect(isBuiltinCodeOrTextEntry(createEntry("everything.efu", "efu", "file"))).toBe(false);
    expect(isBuiltinCodeOrTextEntry(createEntry("report.docx", "docx", "document"))).toBe(false);
    expect(isBuiltinCodeOrTextEntry(createEntry("sheet.xlsx", "xlsx", "document"))).toBe(false);
    expect(isBuiltinCodeOrTextEntry(createEntry("slides.pptx", "pptx", "document"))).toBe(false);
    expect(isBuiltinCodeOrTextEntry(createEntry("manual.pdf", "pdf", "document"))).toBe(false);
    expect(isBuiltinCodeOrTextEntry(createEntry("setup.exe", "exe", "executable"))).toBe(false);
  });

  it("blocks unlisted .efu files before reading regardless of file size", () => {
    const efu = createEntry("everything.efu", "efu", "file", 11 * 1024 * 1024);
    const matched = pluginRegistry.findMatchingPlugin(efu, {});
    expect(matched).toBeNull();

    const decision = evaluatePreviewPolicy(efu, {
      matchedPlugin: matched,
      maxPreviewSizeBytes: 5 * 1024 * 1024,
      allowedExtensions: [],
      excludedExtensions: [],
    });
    expect(decision).toEqual({ status: "unlisted", ext: "efu" });
  });

  it("allows custom extension in allowedExtensions and still enforces maxPreviewSizeBytes", () => {
    const smallEfu = createEntry("small.efu", "efu", "file", 200 * 1024);
    const smallDecision = evaluatePreviewPolicy(smallEfu, {
      matchedPlugin: null,
      maxPreviewSizeBytes: 5 * 1024 * 1024,
      allowedExtensions: ["efu"],
      excludedExtensions: [],
    });
    expect(smallDecision.status).toBe("auto_preview");
    if (smallDecision.status === "auto_preview") {
      expect(smallDecision.needsTextRead).toBe(true);
      expect(smallDecision.matchedByCustomAllowed).toBe(true);
    }

    const hugeEfu = createEntry("huge.efu", "efu", "file", 11 * 1024 * 1024);
    const hugeDecision = evaluatePreviewPolicy(hugeEfu, {
      matchedPlugin: null,
      maxPreviewSizeBytes: 5 * 1024 * 1024,
      allowedExtensions: ["efu"],
      excludedExtensions: [],
    });
    expect(hugeDecision.status).toBe("size_exceeded");
    if (hugeDecision.status === "size_exceeded") {
      expect(hugeDecision.needsTextRead).toBe(true);
    }
  });

  it("gives excludedExtensions highest priority over builtin plugins", () => {
    const csv = createEntry("huge.csv", "csv", "document", 1024);
    const matched = pluginRegistry.findMatchingPlugin(csv, {});
    expect(matched?.id).toBe("builtin.code");

    const decision = evaluatePreviewPolicy(csv, {
      matchedPlugin: matched,
      maxPreviewSizeBytes: 5 * 1024 * 1024,
      allowedExtensions: ["csv"],
      excludedExtensions: [".CSV"],
    });
    expect(decision).toEqual({ status: "excluded", ext: "csv" });
  });

  it("skips backend text reads for image, media, and pdf plugins", () => {
    const cases: FileEntry[] = [
      createEntry("photo.png", "png", "image", 2 * 1024 * 1024),
      createEntry("clip.mp4", "mp4", "video", 3 * 1024 * 1024),
      createEntry("doc.pdf", "pdf", "document", 1 * 1024 * 1024),
    ];

    for (const entry of cases) {
      const matched = pluginRegistry.findMatchingPlugin(entry, {});
      expect(matched).not.toBeNull();
      const decision = evaluatePreviewPolicy(entry, {
        matchedPlugin: matched,
        maxPreviewSizeBytes: 5 * 1024 * 1024,
        allowedExtensions: [],
        excludedExtensions: [],
      });
      expect(decision.status).toBe("auto_preview");
      if (decision.status === "auto_preview") {
        expect(decision.needsTextRead).toBe(false);
      }
    }
  });

  it("allows lazy-loading archive image preview even when container exceeds maxPreviewSizeBytes", () => {
    const largeArchive = createEntry("manga.cbz", "cbz", "archive", 250 * 1024 * 1024);
    const matched = pluginRegistry.findMatchingPlugin(largeArchive, {});
    expect(matched?.id).toBe("rfm.preview.archive-images");
    expect(matched?.bypassSizeLimit).toBe(true);

    const decision = evaluatePreviewPolicy(largeArchive, {
      matchedPlugin: matched,
      maxPreviewSizeBytes: 10 * 1024 * 1024,
      allowedExtensions: [],
      excludedExtensions: [],
    });
    expect(decision.status).toBe("auto_preview");
    if (decision.status === "auto_preview") {
      expect(decision.needsTextRead).toBe(false);
    }
  });

  it("maintains mutual exclusion and config persistence in useAppStore", () => {
    const store = useAppStore.getState();
    store.addPreviewAllowedExtension(".EFU");
    expect(useAppStore.getState().previewAllowedExtensions).toEqual(["efu"]);

    // Adding the same extension to excluded automatically removes it from allowed
    store.addPreviewExcludedExtension("efu");
    expect(useAppStore.getState().previewAllowedExtensions).toEqual([]);
    expect(useAppStore.getState().previewExcludedExtensions).toEqual(["efu"]);

    // Export and re-import preserves both lists cleanly
    store.addPreviewAllowedExtension("srt");
    const exported = useAppStore.getState().exportConfigJson();
    store.resetAllSettings();
    expect(useAppStore.getState().previewAllowedExtensions).toEqual([]);
    expect(useAppStore.getState().previewExcludedExtensions).toEqual([]);

    store.importConfigJson(exported);
    expect(useAppStore.getState().previewAllowedExtensions).toEqual(["srt"]);
    expect(useAppStore.getState().previewExcludedExtensions).toEqual(["efu"]);
    expect(INITIAL_TEXT_PREVIEW_BYTES).toBe(64 * 1024);
  });
});
