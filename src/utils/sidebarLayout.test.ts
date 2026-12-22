import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_BLOCK_HEIGHT,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_BLOCK_HEIGHT,
  MIN_SIDEBAR_WIDTH,
  clampSidebarBlockHeight,
  clampSidebarWidth,
  createDefaultSidebarBlocks,
  moveSidebarBlockInList,
  reorderSidebarBlocksInList,
  sanitizeSidebarBlocks,
  sanitizeSidebarWidth,
} from "./sidebarLayout";

describe("sidebarLayout domain helpers", () => {
  it("creates default sidebar blocks in canonical order", () => {
    expect(createDefaultSidebarBlocks()).toEqual([
      { id: "quickAccess", visible: true, collapsed: false, heightPx: null },
      { id: "bookmarks", visible: true, collapsed: false, heightPx: null },
      { id: "drives", visible: true, collapsed: false, heightPx: null },
    ]);
  });

  it("clamps sidebar width within [MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH]", () => {
    expect(clampSidebarWidth(80)).toBe(MIN_SIDEBAR_WIDTH);
    expect(clampSidebarWidth(999)).toBe(MAX_SIDEBAR_WIDTH);
    expect(clampSidebarWidth(260.4)).toBe(260);
    expect(clampSidebarWidth(Number.NaN)).toBe(DEFAULT_SIDEBAR_WIDTH);
  });

  it("sanitizes raw sidebar width with fallback", () => {
    expect(sanitizeSidebarWidth(300)).toBe(300);
    expect(sanitizeSidebarWidth(50)).toBe(MIN_SIDEBAR_WIDTH);
    expect(sanitizeSidebarWidth("bad", 250)).toBe(250);
    expect(sanitizeSidebarWidth(undefined)).toBe(DEFAULT_SIDEBAR_WIDTH);
  });

  it("clamps sidebar block height and preserves null for auto height", () => {
    expect(clampSidebarBlockHeight(null)).toBeNull();
    expect(clampSidebarBlockHeight(20)).toBe(MIN_SIDEBAR_BLOCK_HEIGHT);
    expect(clampSidebarBlockHeight(900)).toBe(MAX_SIDEBAR_BLOCK_HEIGHT);
    expect(clampSidebarBlockHeight(180.6)).toBe(181);
    expect(clampSidebarBlockHeight(Number.NaN)).toBeNull();
  });

  it("sanitizes sidebar blocks: preserves valid order, deduplicates, drops unknown, appends missing", () => {
    const sanitized = sanitizeSidebarBlocks([
      { id: "drives", visible: true, collapsed: true, heightPx: 140 },
      { id: "unknownBlock", visible: true, collapsed: false, heightPx: 100 },
      { id: "drives", visible: false, collapsed: false, heightPx: 200 },
      { id: "quickAccess", visible: false, collapsed: "invalid", heightPx: 9999 },
    ]);

    expect(sanitized).toEqual([
      { id: "drives", visible: true, collapsed: true, heightPx: 140 },
      { id: "quickAccess", visible: false, collapsed: false, heightPx: MAX_SIDEBAR_BLOCK_HEIGHT },
      { id: "bookmarks", visible: true, collapsed: false, heightPx: null },
    ]);
  });

  it("returns defaults when sanitizeSidebarBlocks receives non-array input", () => {
    expect(sanitizeSidebarBlocks(null)).toEqual(createDefaultSidebarBlocks());
    expect(sanitizeSidebarBlocks({})).toEqual(createDefaultSidebarBlocks());
  });

  it("moves sidebar blocks up and down while clamping at boundaries", () => {
    const initial = createDefaultSidebarBlocks();

    const movedUp = moveSidebarBlockInList(initial, "drives", "up");
    expect(movedUp.map((b) => b.id)).toEqual(["quickAccess", "drives", "bookmarks"]);

    const movedDown = moveSidebarBlockInList(movedUp, "quickAccess", "down");
    expect(movedDown.map((b) => b.id)).toEqual(["drives", "quickAccess", "bookmarks"]);

    // Moving first up or last down is a no-op
    expect(moveSidebarBlockInList(initial, "quickAccess", "up").map((b) => b.id)).toEqual([
      "quickAccess",
      "bookmarks",
      "drives",
    ]);
    expect(moveSidebarBlockInList(initial, "drives", "down").map((b) => b.id)).toEqual([
      "quickAccess",
      "bookmarks",
      "drives",
    ]);
  });

  it("reorders sidebar blocks by drag-and-drop source and target IDs", () => {
    const initial = createDefaultSidebarBlocks();

    const draggedDown = reorderSidebarBlocksInList(initial, "quickAccess", "drives");
    expect(draggedDown.map((b) => b.id)).toEqual(["bookmarks", "drives", "quickAccess"]);

    const draggedUp = reorderSidebarBlocksInList(draggedDown, "quickAccess", "bookmarks");
    expect(draggedUp.map((b) => b.id)).toEqual(["quickAccess", "bookmarks", "drives"]);

    // Same source and target is a no-op
    expect(reorderSidebarBlocksInList(initial, "bookmarks", "bookmarks")).toBe(initial);
  });
});
