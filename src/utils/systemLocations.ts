import type { SystemLocations } from "../types";

export const DRIVES_POLL_INTERVAL_MS = 5000;

/**
 * Shallow-by-field structural comparison of two SystemLocations snapshots so
 * background polling only triggers a React re-render when drive list, labels,
 * or available/total space actually change.
 */
export function areSystemLocationsEqual(
  prev: SystemLocations | null,
  next: SystemLocations | null
): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;

  if (prev.osPlatform !== next.osPlatform || prev.homeDir !== next.homeDir) {
    return false;
  }

  if (prev.volumes.length !== next.volumes.length) {
    return false;
  }
  for (let i = 0; i < prev.volumes.length; i++) {
    const a = prev.volumes[i];
    const b = next.volumes[i];
    if (
      a.mountPoint !== b.mountPoint ||
      a.name !== b.name ||
      a.fileSystem !== b.fileSystem ||
      a.totalSpace !== b.totalSpace ||
      a.availableSpace !== b.availableSpace ||
      a.isRemovable !== b.isRemovable
    ) {
      return false;
    }
  }

  if (prev.specialLocations.length !== next.specialLocations.length) {
    return false;
  }
  for (let i = 0; i < prev.specialLocations.length; i++) {
    const a = prev.specialLocations[i];
    const b = next.specialLocations[i];
    if (
      a.id !== b.id ||
      a.label !== b.label ||
      a.path !== b.path ||
      a.icon !== b.icon
    ) {
      return false;
    }
  }

  return true;
}
