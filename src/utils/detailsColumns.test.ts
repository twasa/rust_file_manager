import { describe, expect, it } from "vitest";
import {
  DEFAULT_DETAILS_COLUMN_ORDER,
  createDefaultDetailsColumnOrder,
  reorderDetailsColumnsInList,
  sanitizeDetailsColumnOrder,
} from "./detailsColumns";

describe("detailsColumns helpers", () => {
  it("returns default column order", () => {
    expect(createDefaultDetailsColumnOrder()).toEqual([
      "name",
      "size",
      "extension",
      "modifiedMs",
    ]);
  });

  it("sanitizes raw column order: deduplicates, drops unknown, appends missing", () => {
    expect(
      sanitizeDetailsColumnOrder(["modifiedMs", "unknown", "modifiedMs", "name"])
    ).toEqual(["modifiedMs", "name", "size", "extension"]);

    expect(sanitizeDetailsColumnOrder(null)).toEqual([...DEFAULT_DETAILS_COLUMN_ORDER]);
  });

  it("reorders columns by source and target IDs", () => {
    const initial = createDefaultDetailsColumnOrder();
    expect(reorderDetailsColumnsInList(initial, "modifiedMs", "size")).toEqual([
      "name",
      "modifiedMs",
      "size",
      "extension",
    ]);
    expect(reorderDetailsColumnsInList(initial, "name", "extension")).toEqual([
      "size",
      "extension",
      "name",
      "modifiedMs",
    ]);
    expect(reorderDetailsColumnsInList(initial, "size", "size")).toBe(initial);
  });
});
