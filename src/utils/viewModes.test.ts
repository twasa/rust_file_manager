import { describe, expect, it } from "vitest";
import {
  VIEW_MODES,
  getCardEstimatedHeight,
  getCompactRowHeight,
  getNextViewMode,
  isGridLikeViewMode,
  isListLikeViewMode,
  isThumbnailSupportedEntry,
  sanitizeViewMode,
} from "./viewModes";
import type { FileEntry } from "../types";

const makeEntry = (overrides: Partial<FileEntry> = {}): FileEntry => ({
  name: "photo.png",
  path: "D:/Gallery/photo.png",
  isDir: false,
  isSymlink: false,
  isHidden: false,
  isReadonly: false,
  size: 2048,
  modifiedMs: 1_700_000_000_000,
  createdMs: 1_700_000_000_000,
  extension: "png",
  kind: "image",
  ...overrides,
});

describe("viewModes helpers", () => {
  it("classifies list-like vs grid-like view modes accurately", () => {
    expect(VIEW_MODES).toEqual(["details", "compact", "tiles", "grid", "largeGrid"]);
    expect(isListLikeViewMode("details")).toBe(true);
    expect(isListLikeViewMode("compact")).toBe(true);
    expect(isGridLikeViewMode("tiles")).toBe(true);
    expect(isGridLikeViewMode("grid")).toBe(true);
    expect(isGridLikeViewMode("largeGrid")).toBe(true);
  });

  it("sanitizes valid and invalid viewMode values with fallback", () => {
    for (const mode of VIEW_MODES) {
      expect(sanitizeViewMode(mode)).toBe(mode);
    }
    expect(sanitizeViewMode("invalid")).toBe("details");
    expect(sanitizeViewMode(null, "grid")).toBe("grid");
  });

  it("cycles through view modes in canonical order", () => {
    expect(getNextViewMode("details")).toBe("compact");
    expect(getNextViewMode("compact")).toBe("tiles");
    expect(getNextViewMode("tiles")).toBe("grid");
    expect(getNextViewMode("grid")).toBe("largeGrid");
    expect(getNextViewMode("largeGrid")).toBe("details");
  });

  it("computes compact row height and card estimated heights", () => {
    expect(getCompactRowHeight(34)).toBe(27);
    expect(getCompactRowHeight(20)).toBe(24);
    expect(getCardEstimatedHeight("tiles")).toBe(64);
    expect(getCardEstimatedHeight("grid")).toBe(140);
    expect(getCardEstimatedHeight("largeGrid")).toBe(210);
  });

  it("detects thumbnail-supported image entries and excludes directories", () => {
    expect(isThumbnailSupportedEntry(makeEntry())).toBe(true);
    expect(
      isThumbnailSupportedEntry(
        makeEntry({ name: "logo.svg", extension: "svg", kind: "file" })
      )
    ).toBe(true);
    expect(
      isThumbnailSupportedEntry(
        makeEntry({ name: "doc.pdf", extension: "pdf", kind: "document" })
      )
    ).toBe(false);
    expect(
      isThumbnailSupportedEntry(
        makeEntry({ name: "images", isDir: true, kind: "directory", extension: "" })
      )
    ).toBe(false);
  });
});
