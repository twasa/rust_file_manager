import { describe, expect, it } from "vitest";
import {
  reorderBookmarksInList,
  sortBookmarksAlphabetically,
} from "./bookmarks";
import type { BookmarkItem } from "../types";

describe("bookmarks utils", () => {
  describe("sortBookmarksAlphabetically", () => {
    it("sorts bookmarks case-insensitively with natural numeric ordering by label", () => {
      const input: BookmarkItem[] = [
        { label: "zeta", path: "D:/zeta" },
        { label: "Alpha 10", path: "D:/alpha10" },
        { label: "alpha 2", path: "D:/alpha2" },
        { label: "Beta", path: "D:/beta" },
      ];
      const snapshot = [...input];

      const sorted = sortBookmarksAlphabetically(input);

      expect(sorted.map((b) => b.label)).toEqual([
        "alpha 2",
        "Alpha 10",
        "Beta",
        "zeta",
      ]);
      // Does not mutate input
      expect(input).toEqual(snapshot);
    });

    it("breaks ties on identical labels using path order", () => {
      const input: BookmarkItem[] = [
        { label: "Work", path: "E:/work" },
        { label: "work", path: "C:/work" },
        { label: "Work", path: "D:/work" },
      ];

      const sorted = sortBookmarksAlphabetically(input);
      expect(sorted.map((b) => b.path)).toEqual([
        "C:/work",
        "D:/work",
        "E:/work",
      ]);
    });

    it("handles empty and single-item lists safely", () => {
      expect(sortBookmarksAlphabetically([])).toEqual([]);
      const single = [{ label: "Only", path: "C:/only" }];
      expect(sortBookmarksAlphabetically(single)).toEqual(single);
    });
  });

  describe("reorderBookmarksInList", () => {
    const sample: BookmarkItem[] = [
      { label: "A", path: "D:/a" },
      { label: "B", path: "D:/b" },
      { label: "C", path: "D:/c" },
      { label: "D", path: "D:/d" },
    ];

    it("moves a bookmark downward to target index without mutating input", () => {
      const snapshot = [...sample];
      const next = reorderBookmarksInList(sample, "D:/a", "D:/c");
      expect(next.map((b) => b.label)).toEqual(["B", "C", "A", "D"]);
      expect(sample).toEqual(snapshot);
    });

    it("moves a bookmark upward to target index", () => {
      const next = reorderBookmarksInList(sample, "D:/d", "D:/b");
      expect(next.map((b) => b.label)).toEqual(["A", "D", "B", "C"]);
    });

    it("matches paths case-insensitively and with backslash/trailing-slash normalization", () => {
      const next = reorderBookmarksInList(sample, "d:\\c\\", "D:/a/");
      expect(next.map((b) => b.label)).toEqual(["C", "A", "B", "D"]);
    });

    it("returns the original list unchanged when source equals target or either is missing", () => {
      expect(reorderBookmarksInList(sample, "D:/b", "D:/b")).toBe(sample);
      expect(reorderBookmarksInList(sample, "D:/missing", "D:/b")).toBe(sample);
      expect(reorderBookmarksInList(sample, "D:/a", "D:/missing")).toBe(sample);
    });
  });
});
