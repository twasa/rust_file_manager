import { describe, expect, it } from "vitest";
import { computeMenuPosition } from "./ContextMenu";

describe("computeMenuPosition", () => {
  const W = 1200;
  const H = 800;

  it("opens at the cursor when the menu fits", () => {
    expect(computeMenuPosition(100, 100, 256, 500, W, H)).toEqual({ left: 100, top: 100 });
  });

  it("flips upward when the cursor is near the bottom edge", () => {
    expect(computeMenuPosition(100, 700, 256, 500, W, H)).toEqual({ left: 100, top: 200 });
  });

  it("flips leftward when the cursor is near the right edge", () => {
    expect(computeMenuPosition(1100, 100, 256, 300, W, H).left).toBe(844);
  });

  it("clamps inside the viewport when neither direction fits", () => {
    expect(computeMenuPosition(100, 400, 256, 600, W, H).top).toBe(192);
  });

  it("never goes above the top margin when the menu is taller than the viewport", () => {
    expect(computeMenuPosition(100, 400, 256, 900, W, H).top).toBe(8);
  });
});
