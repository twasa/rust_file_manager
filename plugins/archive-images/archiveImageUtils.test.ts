import { describe, it, expect } from "vitest";
import type { FileEntry } from "../../src/types";
import {
  clampImageIndex,
  isSupportedArchiveEntry,
  putLruCache,
  stepImageIndex,
  toImageDataUrl,
} from "./archiveImageUtils";

const mockEntry = (name: string, extension: string, isDir = false): FileEntry => ({
  name,
  path: `/archives/${name}`,
  isDir,
  isSymlink: false,
  isHidden: false,
  isReadonly: false,
  size: 1024,
  modifiedMs: Date.now(),
  createdMs: Date.now(),
  extension,
  kind: isDir ? "directory" : "archive",
});

describe("archiveImageUtils", () => {
  it("matches supported archive formats and rejects standalone .gz and directories", () => {
    expect(isSupportedArchiveEntry(mockEntry("photos.zip", "zip"))).toBe(true);
    expect(isSupportedArchiveEntry(mockEntry("comic.CBZ", "CBZ"))).toBe(true);
    expect(isSupportedArchiveEntry(mockEntry("archive.7z", "7z"))).toBe(true);
    expect(isSupportedArchiveEntry(mockEntry("comic.CB7", "CB7"))).toBe(true);
    expect(isSupportedArchiveEntry(mockEntry("photos.rar", "rar"))).toBe(true);
    expect(isSupportedArchiveEntry(mockEntry("comic.CBR", "CBR"))).toBe(true);
    expect(isSupportedArchiveEntry(mockEntry("bundle.tar", "tar"))).toBe(true);
    expect(isSupportedArchiveEntry(mockEntry("bundle.tar.gz", "gz"))).toBe(true);
    expect(isSupportedArchiveEntry(mockEntry("bundle.TGZ", "TGZ"))).toBe(true);

    expect(isSupportedArchiveEntry(mockEntry("single.gz", "gz"))).toBe(false);
    expect(isSupportedArchiveEntry(mockEntry("notes.txt", "txt"))).toBe(false);
    expect(isSupportedArchiveEntry(mockEntry("folder.zip", "zip", true))).toBe(false);
  });

  it("wraps navigation indices safely with stepImageIndex and clampImageIndex", () => {
    expect(stepImageIndex(0, -1, 3)).toBe(2);
    expect(stepImageIndex(2, 1, 3)).toBe(0);
    expect(stepImageIndex(0, 1, 0)).toBe(0);
    expect(clampImageIndex(-5, 3)).toBe(0);
    expect(clampImageIndex(10, 3)).toBe(2);
    expect(clampImageIndex(1, 0)).toBe(0);
  });

  it("builds valid image data URLs", () => {
    expect(toImageDataUrl("image/png", "AAAA")).toBe("data:image/png;base64,AAAA");
  });

  it("evicts oldest entries when LRU cache exceeds capacity", () => {
    const cache = new Map<string, string>();
    putLruCache(cache, "a", "1", 2);
    putLruCache(cache, "b", "2", 2);
    putLruCache(cache, "c", "3", 2);
    expect(Array.from(cache.keys())).toEqual(["b", "c"]);
  });
});
