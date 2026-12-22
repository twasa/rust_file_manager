import type { FileEntry, ViewMode } from "../types";

export const VIEW_MODES: readonly ViewMode[] = [
  "details",
  "compact",
  "tiles",
  "grid",
  "largeGrid",
] as const;

const THUMBNAIL_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "svg",
  "bmp",
  "ico",
  "avif",
]);

export function isGridLikeViewMode(mode?: ViewMode): boolean {
  return mode === "tiles" || mode === "grid" || mode === "largeGrid";
}

export function isListLikeViewMode(mode?: ViewMode): boolean {
  return !isGridLikeViewMode(mode);
}

export function sanitizeViewMode(
  raw: unknown,
  fallback: ViewMode = "details"
): ViewMode {
  if (
    raw === "details" ||
    raw === "compact" ||
    raw === "tiles" ||
    raw === "grid" ||
    raw === "largeGrid"
  ) {
    return raw;
  }
  return fallback;
}

export function getNextViewMode(current: ViewMode): ViewMode {
  const idx = VIEW_MODES.indexOf(current);
  if (idx === -1) return "details";
  return VIEW_MODES[(idx + 1) % VIEW_MODES.length];
}

export function getCompactRowHeight(baseRowHeightPx: number): number {
  const safeBase =
    typeof baseRowHeightPx === "number" && Number.isFinite(baseRowHeightPx)
      ? baseRowHeightPx
      : 34;
  return Math.max(24, Math.round(safeBase * 0.78));
}

export function getCardEstimatedHeight(mode: ViewMode): number {
  switch (mode) {
    case "tiles":
      return 64;
    case "largeGrid":
      return 210;
    case "grid":
    default:
      return 140;
  }
}

export function isThumbnailSupportedEntry(entry: FileEntry): boolean {
  if (entry.isDir) return false;
  if (entry.kind === "image") return true;
  const ext = (entry.extension || "").replace(/^\./, "").toLowerCase();
  return THUMBNAIL_EXTENSIONS.has(ext);
}
