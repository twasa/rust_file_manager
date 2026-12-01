import { describe, expect, it } from "vitest";
import type { FileEntry } from "../types";
import { resolvePendingFocus } from "./focusRestoration";

function makeEntry(name: string, path: string, isDir = true): FileEntry {
  return {
    name,
    path,
    isDir,
    isSymlink: false,
    isHidden: false,
    isReadonly: false,
    size: 0,
    modifiedMs: 0,
    createdMs: 0,
    extension: isDir ? "" : "txt",
    kind: isDir ? "directory" : "file",
  };
}

describe("resolvePendingFocus", () => {
  const childEntries: FileEntry[] = [
    makeEntry("inner_dir", "D:/parent/child/inner_dir", true),
    makeEntry("readme.txt", "D:/parent/child/readme.txt", false),
  ];

  const parentEntries: FileEntry[] = [
    makeEntry("alpha", "D:/parent/alpha", true),
    makeEntry("child", "D:/parent/child", true),
    makeEntry("omega", "D:/parent/omega", true),
    makeEntry("notes.txt", "D:/parent/notes.txt", false),
  ];

  it("waits when listing still belongs to the previous child directory (stale-listing race condition)", () => {
    // Reproduces the v0.7.0 bug: activeTab.path just changed to D:/parent and
    // pendingFocusPath is D:/parent/child, while loading is still false and
    // entries still belong to D:/parent/child before loadDirectory runs.
    const result = resolvePendingFocus({
      pendingFocusPath: "D:/parent/child",
      activeTabPath: "D:/parent",
      loadedForPath: "D:/parent/child",
      listingPath: "D:/parent/child",
      loading: false,
      entries: childEntries,
    });

    expect(result).toEqual({ status: "wait" });
  });

  it("waits while directory is actively loading", () => {
    const result = resolvePendingFocus({
      pendingFocusPath: "D:/parent/child",
      activeTabPath: "D:/parent",
      loadedForPath: "D:/parent",
      listingPath: "D:/parent",
      loading: true,
      entries: parentEntries,
    });

    expect(result).toEqual({ status: "wait" });
  });

  it("waits when pendingFocusPath is null or empty", () => {
    const result = resolvePendingFocus({
      pendingFocusPath: null,
      activeTabPath: "D:/parent",
      loadedForPath: "D:/parent",
      listingPath: "D:/parent",
      loading: false,
      entries: parentEntries,
    });

    expect(result).toEqual({ status: "wait" });
  });

  it("resolves target entry once the parent directory listing finishes loading", () => {
    const result = resolvePendingFocus({
      pendingFocusPath: "D:/parent/child",
      activeTabPath: "D:/parent",
      loadedForPath: "D:/parent",
      listingPath: "D:/parent",
      loading: false,
      entries: parentEntries,
    });

    expect(result).toEqual({
      status: "found",
      index: 1,
      entry: parentEntries[1],
    });
  });

  it("matches paths case-insensitively and across slash/drive normalization", () => {
    const result = resolvePendingFocus({
      pendingFocusPath: "d:\\parent\\CHILD\\",
      activeTabPath: "d:/parent/",
      loadedForPath: "D:/parent",
      listingPath: "D:/parent",
      loading: false,
      entries: parentEntries,
    });

    expect(result).toEqual({
      status: "found",
      index: 1,
      entry: parentEntries[1],
    });
  });

  it("handles Windows drive root parent directory", () => {
    const rootEntries = [
      makeEntry("dev", "D:/dev", true),
      makeEntry("projects", "D:/projects", true),
    ];

    const result = resolvePendingFocus({
      pendingFocusPath: "D:/projects",
      activeTabPath: "D:/",
      loadedForPath: "D:/",
      listingPath: "D:/",
      loading: false,
      entries: rootEntries,
    });

    expect(result).toEqual({
      status: "found",
      index: 1,
      entry: rootEntries[1],
    });
  });

  it("falls back to basename match when backend canonicalized a symlink/junction parent path", () => {
    const canonicalParentEntries = [
      makeEntry("alpha", "E:/real_target/alpha", true),
      makeEntry("sub", "E:/real_target/sub", true),
    ];

    const result = resolvePendingFocus({
      pendingFocusPath: "D:/link_dir/sub",
      activeTabPath: "D:/link_dir",
      loadedForPath: "D:/link_dir",
      listingPath: "E:/real_target",
      loading: false,
      entries: canonicalParentEntries,
    });

    expect(result).toEqual({
      status: "found",
      index: 1,
      entry: canonicalParentEntries[1],
    });
  });

  it("returns not_found only when the matching parent directory is loaded and entry is absent", () => {
    const result = resolvePendingFocus({
      pendingFocusPath: "D:/parent/deleted_folder",
      activeTabPath: "D:/parent",
      loadedForPath: "D:/parent",
      listingPath: "D:/parent",
      loading: false,
      entries: parentEntries,
    });

    expect(result).toEqual({ status: "not_found" });
  });
});
