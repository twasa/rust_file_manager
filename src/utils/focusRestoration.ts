import type { FileEntry } from "../types";
import { normalizeTabPath } from "../store/useAppStore";

export type PendingFocusResolution =
  | { status: "wait" }
  | { status: "found"; index: number; entry: FileEntry }
  | { status: "not_found" };

export interface ResolvePendingFocusOptions {
  pendingFocusPath: string | null | undefined;
  activeTabPath: string | null | undefined;
  loadedForPath: string | null | undefined;
  listingPath: string | null | undefined;
  loading: boolean;
  entries: FileEntry[];
}

function extractBaseName(normalizedPath: string): string {
  const trimmed = normalizedPath.replace(/\/+$/, "");
  const lastSlash = trimmed.lastIndexOf("/");
  return lastSlash === -1 ? trimmed : trimmed.slice(lastSlash + 1);
}

/**
 * 決定回到上一層或歷史導覽時，是否可立即套用 pendingFocusPath 選取與聚焦。
 *
 * 關鍵防護：在 React 切換目錄的第一次渲染期間，activeTab.path 與 pendingFocusPath 已更新，
 * 但 loadDirectory 尚未開始或尚未完成，此時 listing 仍屬於上一個子目錄。
 * 唯有當 loading === false 且 loadedForPath 與 activeTabPath 一致時，才允許查找或清除 pendingFocusPath。
 */
export function resolvePendingFocus({
  pendingFocusPath,
  activeTabPath,
  loadedForPath,
  listingPath,
  loading,
  entries,
}: ResolvePendingFocusOptions): PendingFocusResolution {
  if (!pendingFocusPath) {
    return { status: "wait" };
  }

  const normActive = normalizeTabPath(activeTabPath || "");
  const normLoaded = normalizeTabPath(loadedForPath || "");
  if (loading || !normActive || !normLoaded) {
    return { status: "wait" };
  }

  if (normLoaded.toLowerCase() !== normActive.toLowerCase()) {
    return { status: "wait" };
  }

  const normTarget = normalizeTabPath(pendingFocusPath).toLowerCase();
  if (!normTarget) {
    return { status: "not_found" };
  }

  let targetIndex = entries.findIndex(
    (entry) => normalizeTabPath(entry.path).toLowerCase() === normTarget
  );

  // 若後端 canonicalize 將 symlink/junction 或 "~" 解析成不同真實路徑，回退改以直接子目錄名稱比對
  if (targetIndex === -1 && listingPath) {
    const normListing = normalizeTabPath(listingPath);
    if (normListing && normListing.toLowerCase() !== normActive.toLowerCase()) {
      const targetName = extractBaseName(normTarget);
      if (targetName) {
        targetIndex = entries.findIndex(
          (entry) => entry.name.toLowerCase() === targetName
        );
      }
    }
  }

  if (targetIndex !== -1) {
    return {
      status: "found",
      index: targetIndex,
      entry: entries[targetIndex],
    };
  }

  return { status: "not_found" };
}
