import type { DetailsColumnId } from "../types";

export const DEFAULT_DETAILS_COLUMN_ORDER: readonly DetailsColumnId[] = [
  "name",
  "size",
  "extension",
  "modifiedMs",
] as const;

function isDetailsColumnId(value: unknown): value is DetailsColumnId {
  return (
    value === "name" ||
    value === "size" ||
    value === "extension" ||
    value === "modifiedMs"
  );
}

export function createDefaultDetailsColumnOrder(): DetailsColumnId[] {
  return [...DEFAULT_DETAILS_COLUMN_ORDER];
}

export function sanitizeDetailsColumnOrder(raw: unknown): DetailsColumnId[] {
  if (!Array.isArray(raw)) {
    return createDefaultDetailsColumnOrder();
  }

  const seen = new Set<DetailsColumnId>();
  const result: DetailsColumnId[] = [];

  for (const item of raw) {
    if (!isDetailsColumnId(item) || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }

  for (const id of DEFAULT_DETAILS_COLUMN_ORDER) {
    if (!seen.has(id)) {
      result.push(id);
    }
  }

  return result;
}

export function reorderDetailsColumnsInList(
  order: DetailsColumnId[],
  fromId: DetailsColumnId,
  toId: DetailsColumnId
): DetailsColumnId[] {
  if (fromId === toId) return order;
  const fromIndex = order.indexOf(fromId);
  const toIndex = order.indexOf(toId);
  if (fromIndex === -1 || toIndex === -1) return order;

  const next = [...order];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
