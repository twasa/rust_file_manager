import { describe, expect, it } from "vitest";
import {
  canSortAnyBookmarkSection,
  isBookmarksSortedAsc,
  moveBookmarkToGroupInList,
  reorderBookmarkGroupsInList,
  reorderBookmarksInList,
  sanitizeBookmarkGroups,
  sanitizeBookmarks,
  sortBookmarkGroupAlphabetically,
  sortBookmarksAlphabetically,
  toggleBookmarksSortOrder,
} from "./bookmarks";
import type { BookmarkGroup, BookmarkItem } from "../types";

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

    it("sorts bookmarks within each group and within ungrouped independently", () => {
      const input: BookmarkItem[] = [
        { label: "Z-Ungrouped", path: "D:/zu" },
        { label: "Z-Work", path: "D:/zw", groupId: "g1" },
        { label: "A-Ungrouped", path: "D:/au" },
        { label: "A-Work", path: "D:/aw", groupId: "g1" },
        { label: "B-Media", path: "D:/bm", groupId: "g2" },
        { label: "A-Media", path: "D:/am", groupId: "g2" },
      ];

      const sorted = sortBookmarksAlphabetically(input);
      expect(
        sorted.filter((b) => b.groupId === "g1").map((b) => b.label)
      ).toEqual(["A-Work", "Z-Work"]);
      expect(
        sorted.filter((b) => b.groupId === "g2").map((b) => b.label)
      ).toEqual(["A-Media", "B-Media"]);
      expect(
        sorted.filter((b) => !b.groupId).map((b) => b.label)
      ).toEqual(["A-Ungrouped", "Z-Ungrouped"]);
    });

    it("handles empty and single-item lists safely", () => {
      expect(sortBookmarksAlphabetically([])).toEqual([]);
      const single = [{ label: "Only", path: "C:/only" }];
      expect(sortBookmarksAlphabetically(single)).toEqual(single);
    });

    it("places English/Latin labels before CJK labels in A-Z order and reverses cleanly in Z-A", () => {
      const input: BookmarkItem[] = [
        { label: "我的雲端硬碟", path: "G:/我的雲端硬碟" },
        { label: "william", path: "C:/Users/william" },
        { label: "devops_workspace", path: "D:/devops_workspace" },
        { label: "Lyrics", path: "G:/Lyrics" },
      ];

      const asc = sortBookmarksAlphabetically(input, "asc");
      expect(asc.map((b) => b.label)).toEqual([
        "devops_workspace",
        "Lyrics",
        "william",
        "我的雲端硬碟",
      ]);
      expect(isBookmarksSortedAsc(asc)).toBe(true);

      const toggledToDesc = toggleBookmarksSortOrder(asc);
      expect(toggledToDesc.map((b) => b.label)).toEqual([
        "我的雲端硬碟",
        "william",
        "Lyrics",
        "devops_workspace",
      ]);
      expect(isBookmarksSortedAsc(toggledToDesc)).toBe(false);

      const toggledBackToAsc = toggleBookmarksSortOrder(toggledToDesc);
      expect(toggledBackToAsc.map((b) => b.label)).toEqual([
        "devops_workspace",
        "Lyrics",
        "william",
        "我的雲端硬碟",
      ]);
    });
  });

  describe("sortBookmarkGroupAlphabetically", () => {
    it("sorts only the specified group while leaving other groups and ungrouped untouched", () => {
      const input: BookmarkItem[] = [
        { label: "Z-Ungrouped", path: "D:/zu" },
        { label: "A-Ungrouped", path: "D:/au" },
        { label: "Z-Work", path: "D:/zw", groupId: "g1" },
        { label: "A-Work", path: "D:/aw", groupId: "g1" },
      ];

      const next = sortBookmarkGroupAlphabetically(input, "g1");
      expect(
        next.filter((b) => b.groupId === "g1").map((b) => b.label)
      ).toEqual(["A-Work", "Z-Work"]);
      expect(next.filter((b) => !b.groupId).map((b) => b.label)).toEqual([
        "Z-Ungrouped",
        "A-Ungrouped",
      ]);
    });
  });

  describe("canSortAnyBookmarkSection", () => {
    it("returns true only when at least one group or ungrouped section has 2+ bookmarks", () => {
      expect(canSortAnyBookmarkSection([])).toBe(false);
      expect(
        canSortAnyBookmarkSection([
          { label: "A", path: "D:/a", groupId: "g1" },
          { label: "B", path: "D:/b" },
        ])
      ).toBe(false);
      expect(
        canSortAnyBookmarkSection([
          { label: "A", path: "D:/a", groupId: "g1" },
          { label: "B", path: "D:/b", groupId: "g1" },
        ])
      ).toBe(true);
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

    it("adopts target groupId when dragging a bookmark onto a bookmark in another group", () => {
      const grouped: BookmarkItem[] = [
        { label: "Work1", path: "D:/w1", groupId: "g1" },
        { label: "Media1", path: "D:/m1", groupId: "g2" },
        { label: "Free1", path: "D:/f1" },
      ];

      const movedToG1 = reorderBookmarksInList(grouped, "D:/f1", "D:/w1");
      expect(movedToG1[0]).toEqual({
        label: "Free1",
        path: "D:/f1",
        groupId: "g1",
      });

      const movedToUngrouped = reorderBookmarksInList(grouped, "D:/w1", "D:/f1");
      const movedItem = movedToUngrouped.find((b) => b.path === "D:/w1");
      expect(movedItem?.groupId).toBeUndefined();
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

  describe("moveBookmarkToGroupInList & reorderBookmarkGroupsInList", () => {
    it("moves a bookmark to a target group or ungroups it", () => {
      const list: BookmarkItem[] = [
        { label: "A", path: "D:/a" },
        { label: "B", path: "D:/b", groupId: "g1" },
      ];
      const inG1 = moveBookmarkToGroupInList(list, "D:/a", "g1");
      expect(inG1.find((b) => b.path === "D:/a")?.groupId).toBe("g1");

      const ungrouped = moveBookmarkToGroupInList(inG1, "D:/b", null);
      expect(ungrouped.find((b) => b.path === "D:/b")?.groupId).toBeUndefined();
    });

    it("reorders bookmark groups without mutating input", () => {
      const groups: BookmarkGroup[] = [
        { id: "g1", name: "Work", collapsed: false },
        { id: "g2", name: "Media", collapsed: true },
        { id: "g3", name: "Archive", collapsed: false },
      ];
      const next = reorderBookmarkGroupsInList(groups, "g3", "g1");
      expect(next.map((g) => g.id)).toEqual(["g3", "g1", "g2"]);
      expect(groups.map((g) => g.id)).toEqual(["g1", "g2", "g3"]);
    });
  });

  describe("sanitizeBookmarkGroups & sanitizeBookmarks", () => {
    it("sanitizes groups and drops orphaned groupIds on bookmarks", () => {
      const groups = sanitizeBookmarkGroups([
        { id: "g1", name: " Work ", collapsed: true },
        { id: "g1", name: "Duplicate", collapsed: false },
        { id: "", name: "EmptyId", collapsed: false },
        { id: "g2", name: "   ", collapsed: false },
        null,
      ]);
      expect(groups).toEqual([{ id: "g1", name: "Work", collapsed: true }]);

      const validIds = new Set(groups.map((g) => g.id));
      const bookmarks = sanitizeBookmarks(
        [
          { label: "Valid", path: "D:/v", groupId: "g1" },
          { label: "Orphan", path: "D:/o", groupId: "deleted_group" },
          { label: "Plain", path: "D:/p" },
          { label: 123, path: "bad" },
        ],
        validIds
      );
      expect(bookmarks).toEqual([
        { label: "Valid", path: "D:/v", groupId: "g1" },
        { label: "Orphan", path: "D:/o" },
        { label: "Plain", path: "D:/p" },
      ]);
    });
  });
});
