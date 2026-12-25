import type { BookmarkGroup, BookmarkItem } from "../types";

export function normalizeBookmarkPathKey(p: string): string {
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

function compareBookmarks(a: BookmarkItem, b: BookmarkItem): number {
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
}

function normalizeGroupId(groupId?: string | null): string | undefined {
  if (typeof groupId !== "string") return undefined;
  const trimmed = groupId.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function withGroupId(item: BookmarkItem, groupId?: string | null): BookmarkItem {
  const normalized = normalizeGroupId(groupId);
  if (normalized) {
    return { label: item.label, path: item.path, groupId: normalized };
  }
  return { label: item.label, path: item.path };
}

export function sortBookmarksAlphabetically(
  bookmarks: BookmarkItem[]
): BookmarkItem[] {
  if (bookmarks.length <= 1) {
    return [...bookmarks];
  }

  // Group indices by groupKey (preserving group slots in-place)
  const buckets = new Map<string, { indices: number[]; items: BookmarkItem[] }>();
  bookmarks.forEach((bm, idx) => {
    const key = normalizeGroupId(bm.groupId) ?? "__ungrouped__";
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { indices: [], items: [] };
      buckets.set(key, bucket);
    }
    bucket.indices.push(idx);
    bucket.items.push(bm);
  });

  const next = [...bookmarks];
  for (const bucket of buckets.values()) {
    if (bucket.items.length <= 1) continue;
    const sorted = [...bucket.items].sort(compareBookmarks);
    bucket.indices.forEach((slotIdx, i) => {
      next[slotIdx] = sorted[i];
    });
  }
  return next;
}

export function sortBookmarkGroupAlphabetically(
  bookmarks: BookmarkItem[],
  groupId: string
): BookmarkItem[] {
  const targetGroup = normalizeGroupId(groupId);
  if (!targetGroup) return bookmarks;

  const indices: number[] = [];
  const items: BookmarkItem[] = [];
  bookmarks.forEach((bm, idx) => {
    if (normalizeGroupId(bm.groupId) === targetGroup) {
      indices.push(idx);
      items.push(bm);
    }
  });
  if (items.length <= 1) return bookmarks;

  const sorted = [...items].sort(compareBookmarks);
  const next = [...bookmarks];
  indices.forEach((slotIdx, i) => {
    next[slotIdx] = sorted[i];
  });
  return next;
}

export function canSortAnyBookmarkSection(bookmarks: BookmarkItem[]): boolean {
  if (bookmarks.length < 2) return false;
  const counts = new Map<string, number>();
  for (const bm of bookmarks) {
    const key = normalizeGroupId(bm.groupId) ?? "__ungrouped__";
    const nextCount = (counts.get(key) ?? 0) + 1;
    if (nextCount >= 2) return true;
    counts.set(key, nextCount);
  }
  return false;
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

  const targetGroupId = normalizeGroupId(bookmarks[toIndex].groupId);
  const next = [...bookmarks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, withGroupId(moved, targetGroupId));
  return next;
}

export function moveBookmarkToGroupInList(
  bookmarks: BookmarkItem[],
  path: string,
  groupId: string | null
): BookmarkItem[] {
  const key = normalizeBookmarkPathKey(path);
  if (!key) return bookmarks;

  const idx = bookmarks.findIndex(
    (b) => normalizeBookmarkPathKey(b.path) === key
  );
  if (idx === -1) return bookmarks;

  const nextGroup = normalizeGroupId(groupId);
  const currentGroup = normalizeGroupId(bookmarks[idx].groupId);
  if (nextGroup === currentGroup) return bookmarks;

  const next = [...bookmarks];
  next[idx] = withGroupId(bookmarks[idx], nextGroup);
  return next;
}

export function reorderBookmarkGroupsInList(
  groups: BookmarkGroup[],
  fromGroupId: string,
  toGroupId: string
): BookmarkGroup[] {
  if (!fromGroupId || !toGroupId || fromGroupId === toGroupId) {
    return groups;
  }
  const fromIndex = groups.findIndex((g) => g.id === fromGroupId);
  const toIndex = groups.findIndex((g) => g.id === toGroupId);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
    return groups;
  }
  const next = [...groups];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function sanitizeBookmarkGroups(raw: unknown): BookmarkGroup[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: BookmarkGroup[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.id !== "string" || typeof candidate.name !== "string") {
      continue;
    }
    const id = candidate.id.trim();
    const name = candidate.name.trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    result.push({
      id,
      name,
      collapsed:
        typeof candidate.collapsed === "boolean" ? candidate.collapsed : false,
    });
  }
  return result;
}

export function sanitizeBookmarks(
  raw: unknown,
  validGroupIds: Set<string>
): BookmarkItem[] {
  if (!Array.isArray(raw)) return [];
  const result: BookmarkItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    if (
      typeof candidate.label !== "string" ||
      typeof candidate.path !== "string"
    ) {
      continue;
    }
    const rawGroupId = normalizeGroupId(
      typeof candidate.groupId === "string" ? candidate.groupId : undefined
    );
    const validGroupId =
      rawGroupId && validGroupIds.has(rawGroupId) ? rawGroupId : undefined;
    result.push(
      validGroupId
        ? {
            label: candidate.label,
            path: candidate.path,
            groupId: validGroupId,
          }
        : {
            label: candidate.label,
            path: candidate.path,
          }
    );
  }
  return result;
}
