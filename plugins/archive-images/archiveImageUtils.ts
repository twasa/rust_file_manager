import type { FileEntry } from "../../src/types";

export const ARCHIVE_PATH_SEP = "::";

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

export const SUPPORTED_ARCHIVE_IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "bmp",
  "ico",
  "avif",
]);

export function isSupportedArchivePath(path: string): boolean {
  const lower = path.trim().toLowerCase();
  if (lower.endsWith(".tar.gz")) return true;
  const lastDot = lower.lastIndexOf(".");
  if (lastDot < 0) return false;
  return SUPPORTED_SINGLE_EXTENSIONS.has(lower.slice(lastDot + 1));
}

/**
 * Determine whether a FileEntry is a supported archive container for browsing/previewing.
 * Carefully matches `.tar.gz` via filename suffix while rejecting standalone `.gz` files.
 */
export function isSupportedArchiveEntry(entry: FileEntry): boolean {
  if (entry.isDir) return false;
  if (isVirtualArchivePath(entry.path)) return false;
  const lowerName = (entry.name || "").trim().toLowerCase();
  if (lowerName.endsWith(".tar.gz")) {
    return true;
  }
  const ext = (entry.extension || "").trim().toLowerCase();
  return SUPPORTED_SINGLE_EXTENSIONS.has(ext);
}

export function toVirtualArchiveRootPath(archivePath: string): string {
  const clean = archivePath.replace(/\\/g, "/");
  return clean.includes(ARCHIVE_PATH_SEP) ? clean : `${clean}${ARCHIVE_PATH_SEP}`;
}

export function parseVirtualArchivePath(
  rawPath: string
): { archivePath: string; innerPath: string } | null {
  const sepIdx = rawPath.indexOf(ARCHIVE_PATH_SEP);
  if (sepIdx <= 0) return null;
  const archivePath = rawPath.slice(0, sepIdx).trim();
  if (!isSupportedArchivePath(archivePath)) return null;
  const innerPath = rawPath
    .slice(sepIdx + ARCHIVE_PATH_SEP.length)
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
  return { archivePath, innerPath };
}

export function isVirtualArchivePath(rawPath: string): boolean {
  return parseVirtualArchivePath(rawPath) !== null;
}

export function isVirtualArchiveImageEntry(entry: FileEntry): boolean {
  if (entry.isDir) return false;
  const parsed = parseVirtualArchivePath(entry.path);
  if (!parsed || !parsed.innerPath) return false;
  const ext = (entry.extension || "").trim().toLowerCase();
  return SUPPORTED_ARCHIVE_IMAGE_EXTENSIONS.has(ext);
}

export function isArchivePluginEnabled(
  pluginsConfig: Record<string, boolean>
): boolean {
  return pluginsConfig["rfm.preview.archive-images"] ?? true;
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

export function normalizeArchivePasswordKey(archivePath: string): string {
  return archivePath.replace(/\\/g, "/").trim().toLowerCase();
}

export type ArchivePasswordErrorKind = "required" | "invalid" | null;

export function classifyArchivePasswordError(err: unknown): ArchivePasswordErrorKind {
  const msg = String(err ?? "");
  if (msg.includes("ARCHIVE_INVALID_PASSWORD")) {
    return "invalid";
  }
  if (msg.includes("ARCHIVE_PASSWORD_REQUIRED")) {
    return "required";
  }
  const lower = msg.toLowerCase();
  if (lower.includes("incorrect archive password") || lower.includes("invalid password")) {
    return "invalid";
  }
  if (lower.includes("password-protected") || lower.includes("password required")) {
    return "required";
  }
  return null;
}
