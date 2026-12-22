import type { SidebarBlockConfig, SidebarBlockId } from "../types";

export const SIDEBAR_BLOCK_IDS: readonly SidebarBlockId[] = [
  "quickAccess",
  "bookmarks",
  "drives",
] as const;

export const DEFAULT_SIDEBAR_WIDTH = 224;
export const MIN_SIDEBAR_WIDTH = 160;
export const MAX_SIDEBAR_WIDTH = 420;

export const MIN_SIDEBAR_BLOCK_HEIGHT = 72;
export const MAX_SIDEBAR_BLOCK_HEIGHT = 600;

function isSidebarBlockId(value: unknown): value is SidebarBlockId {
  return (
    value === "quickAccess" || value === "bookmarks" || value === "drives"
  );
}

export function createDefaultSidebarBlocks(): SidebarBlockConfig[] {
  return SIDEBAR_BLOCK_IDS.map((id) => ({
    id,
    visible: true,
    collapsed: false,
    heightPx: null,
  }));
}

export function clampSidebarWidth(width: number): number {
  if (typeof width !== "number" || !Number.isFinite(width)) {
    return DEFAULT_SIDEBAR_WIDTH;
  }
  return Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, Math.round(width)));
}

export function sanitizeSidebarWidth(
  raw: unknown,
  fallback = DEFAULT_SIDEBAR_WIDTH
): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return clampSidebarWidth(fallback);
  }
  return clampSidebarWidth(raw);
}

export function clampSidebarBlockHeight(height: number | null): number | null {
  if (height === null) return null;
  if (typeof height !== "number" || !Number.isFinite(height)) {
    return null;
  }
  return Math.max(
    MIN_SIDEBAR_BLOCK_HEIGHT,
    Math.min(MAX_SIDEBAR_BLOCK_HEIGHT, Math.round(height))
  );
}

export function sanitizeSidebarBlocks(raw: unknown): SidebarBlockConfig[] {
  if (!Array.isArray(raw)) {
    return createDefaultSidebarBlocks();
  }

  const seen = new Set<SidebarBlockId>();
  const result: SidebarBlockConfig[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    if (!isSidebarBlockId(candidate.id) || seen.has(candidate.id)) continue;

    seen.add(candidate.id);
    result.push({
      id: candidate.id,
      visible: typeof candidate.visible === "boolean" ? candidate.visible : true,
      collapsed:
        typeof candidate.collapsed === "boolean" ? candidate.collapsed : false,
      heightPx:
        candidate.heightPx === null || candidate.heightPx === undefined
          ? null
          : clampSidebarBlockHeight(
              typeof candidate.heightPx === "number" ? candidate.heightPx : null
            ),
    });
  }

  for (const id of SIDEBAR_BLOCK_IDS) {
    if (!seen.has(id)) {
      result.push({
        id,
        visible: true,
        collapsed: false,
        heightPx: null,
      });
    }
  }

  return result;
}

export function moveSidebarBlockInList(
  blocks: SidebarBlockConfig[],
  id: SidebarBlockId,
  direction: "up" | "down"
): SidebarBlockConfig[] {
  const index = blocks.findIndex((b) => b.id === id);
  if (index === -1) return blocks;
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= blocks.length) return blocks;

  const next = [...blocks];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function reorderSidebarBlocksInList(
  blocks: SidebarBlockConfig[],
  fromId: SidebarBlockId,
  toId: SidebarBlockId
): SidebarBlockConfig[] {
  if (fromId === toId) return blocks;
  const fromIndex = blocks.findIndex((b) => b.id === fromId);
  const toIndex = blocks.findIndex((b) => b.id === toId);
  if (fromIndex === -1 || toIndex === -1) return blocks;

  const next = [...blocks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
