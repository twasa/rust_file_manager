import type { FileEntry } from "../../src/types";

export const SUPPORTED_ARCHIVE_EXTENSIONS: readonly string[] = [
  ".zip",
  ".cbz",
  ".7z",
  ".cb7",
  ".rar",
  ".cbr",
  ".tar",
  ".tar.gz",
  ".tgz",
];

const SUPPORTED_SINGLE_EXTENSIONS = new Set([
  "zip",
  "cbz",
  "7z",
  "cb7",
  "rar",
  "cbr",
  "tar",
  "tgz",
]);

/**
 * Determine whether a FileEntry is a supported archive container for image previewing.
 * Carefully matches `.tar.gz` via filename suffix while rejecting standalone `.gz` files.
 */
export function isSupportedArchiveEntry(entry: FileEntry): boolean {
  if (entry.isDir) return false;
  const lowerName = (entry.name || "").trim().toLowerCase();
  if (lowerName.endsWith(".tar.gz")) {
    return true;
  }
  const ext = (entry.extension || "").trim().toLowerCase();
  return SUPPORTED_SINGLE_EXTENSIONS.has(ext);
}

export function toImageDataUrl(mimeType: string, dataBase64: string): string {
  return `data:${mimeType};base64,${dataBase64}`;
}

export function clampImageIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(total - 1, index));
}

export function stepImageIndex(current: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return (current + delta + total) % total;
}

/**
 * Bounded insertion into a Map used as a simple LRU cache (evicts oldest entry when over capacity).
 */
export function putLruCache<K, V>(cache: Map<K, V>, key: K, value: V, maxEntries: number): void {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, value);
  while (cache.size > maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}
