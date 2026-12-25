import type { BookmarkItem } from "../types";

function normalizeBookmarkPathKey(p: string): string {
  if (!p) return "";
  let norm = p.trim().replace(/\\/g, "/");
  if (/^[a-zA-Z]:/.test(norm)) {
    norm = norm[0].toUpperCase() + norm.slice(1);
    if (norm.length === 2) {
      norm += "/";
    }
  }
  if (norm.length > 3 && norm.endsWith("/")) {
    norm = norm.replace(/\/+$/, "");
  } else if (
    norm.length > 1 &&
    !/^[a-zA-Z]:\/$/.test(norm) &&
    norm.endsWith("/")
  ) {
    norm = norm.replace(/\/+$/, "");
  }
  return norm.toLowerCase();
}

export function sortBookmarksAlphabetically(
  bookmarks: BookmarkItem[]
): BookmarkItem[] {
  if (bookmarks.length <= 1) {
    return [...bookmarks];
  }
  return [...bookmarks].sort((a, b) => {
    const labelCmp = a.label.localeCompare(b.label, undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (labelCmp !== 0) {
      return labelCmp;
    }
    return a.path.localeCompare(b.path, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });
}

export function reorderBookmarksInList(
  bookmarks: BookmarkItem[],
  fromPath: string,
  toPath: string
): BookmarkItem[] {
  const fromKey = normalizeBookmarkPathKey(fromPath);
  const toKey = normalizeBookmarkPathKey(toPath);
  if (!fromKey || !toKey || fromKey === toKey) {
    return bookmarks;
  }

  const fromIndex = bookmarks.findIndex(
    (b) => normalizeBookmarkPathKey(b.path) === fromKey
  );
  const toIndex = bookmarks.findIndex(
    (b) => normalizeBookmarkPathKey(b.path) === toKey
  );
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
    return bookmarks;
  }

  const next = [...bookmarks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
