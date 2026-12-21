/**
 * Normalizes a directory path for cross-platform comparison against `fs://dir-changed`
 * events emitted by the Rust filesystem watcher.
 * - Converts backslashes to forward slashes.
 * - Strips trailing slashes except POSIX root (`/`) and Windows drive root (`c:/`).
 * - Lowercases Windows drive-letter paths for case-insensitive matching.
 */
export function normalizeDirMatchKey(raw: string): string {
  const trimmed = raw.trim().replace(/\\/g, "/");
  if (!trimmed) return "";
  if (trimmed === "/") return "/";
  const isWinDrive = /^[a-zA-Z]:/.test(trimmed);
  const withoutTrailing =
    isWinDrive && trimmed.length <= 3
      ? `${trimmed.slice(0, 2)}/`
      : trimmed.replace(/\/+$/, "");
  return isWinDrive ? withoutTrailing.toLowerCase() : withoutTrailing;
}

/**
 * Returns true if any changed directory reported by the OS watcher matches
 * one of the currently open pane directory paths.
 */
export function doesDirChangeAffectPanes(
  changedPaths: readonly string[],
  openPanePaths: readonly string[]
): boolean {
  if (changedPaths.length === 0 || openPanePaths.length === 0) return false;
  const openSet = new Set(
    openPanePaths.map(normalizeDirMatchKey).filter(Boolean)
  );
  if (openSet.size === 0) return false;
  return changedPaths.some((changed) => openSet.has(normalizeDirMatchKey(changed)));
}
