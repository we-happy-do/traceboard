import type { Id } from './contracts';

/**
 * Merges a reordered visible status ID sequence back into the full status ID list,
 * keeping any hidden or disabled IDs anchored at their original slot indices.
 * Returns `null` if either sequence contains duplicates or `reorderedVisibleIds`
 * references an ID absent from `allStatusIds`.
 */
export function mergeStatusOrder(allStatusIds: readonly Id[], reorderedVisibleIds: readonly Id[]): Id[] | null {
  const allSet = new Set(allStatusIds);
  if (allSet.size !== allStatusIds.length) return null;

  const visibleSet = new Set(reorderedVisibleIds);
  if (visibleSet.size !== reorderedVisibleIds.length) return null;

  for (const id of reorderedVisibleIds) {
    if (!allSet.has(id)) return null;
  }

  let cursor = 0;
  return allStatusIds.map((id) => (visibleSet.has(id) ? reorderedVisibleIds[cursor++] : id));
}

/**
 * Returns `true` if two ID sequences differ in length or element order.
 */
export function hasOrderChanged(prevIds: readonly string[], nextIds: readonly string[]): boolean {
  return prevIds.length !== nextIds.length || prevIds.some((id, idx) => id !== nextIds[idx]);
}

/**
 * Reorders `items` to match `orderedIds` using `getId`, returning a shallow copy of
 * `items` unchanged if lengths mismatch, keys repeat, or any key is missing.
 */
export function reorderItemsByIds<T>(
  items: readonly T[],
  orderedIds: readonly string[],
  getId: (item: T) => string,
): T[] {
  if (orderedIds.length !== items.length) return [...items];

  const byId = new Map<string, T>();
  for (const item of items) {
    const id = getId(item);
    if (byId.has(id)) return [...items];
    byId.set(id, item);
  }

  const reordered: T[] = [];
  for (const id of orderedIds) {
    if (!byId.has(id)) return [...items];
    reordered.push(byId.get(id)!);
    byId.delete(id);
  }
  return reordered;
}
