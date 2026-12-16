export type LayerOrderMove = 'up' | 'down' | 'top' | 'bottom';

export function getNodeZIndex(node: { zIndex?: number; type?: string }): number {
  if (typeof node.zIndex === 'number' && Number.isFinite(node.zIndex)) {
    return node.zIndex;
  }
  return node.type === 'artboardNode' ? 0 : 10;
}

/**
 * Sorts nodes top-to-bottom for a Figma-style Layers panel (highest zIndex first).
 */
export function sortNodesByLayerOrder<T extends { id: string; zIndex?: number; type?: string }>(
  nodes: T[]
): T[] {
  return [...nodes].sort((a, b) => {
    const diff = getNodeZIndex(b) - getNodeZIndex(a);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Computes the next zIndex when inserting a new node.
 * Artboards sit below content (0..9); regular elements sit at >= 10.
 */
export function getNextLayerZIndex(
  nodes: Array<{ zIndex?: number; type?: string }>,
  isArtboard = false
): number {
  if (isArtboard) {
    const artZs = nodes.filter((n) => n.type === 'artboardNode').map((n) => getNodeZIndex(n));
    return artZs.length === 0 ? 0 : Math.min(5, Math.max(...artZs) + 1);
  }
  const maxZ = nodes.reduce((max, n) => Math.max(max, getNodeZIndex(n)), 9);
  return maxZ + 1;
}

/**
 * Reorders a node's zIndex cleanly among all nodes ('up' moves toward top/front, 'down' toward bottom/back).
 */
export function reorderLayerZIndex<T extends { id: string; zIndex?: number; type?: string }>(
  nodes: T[],
  targetId: string,
  move: LayerOrderMove
): T[] {
  if (nodes.length <= 1) return nodes;
  // Ascending order (bottom -> top)
  const asc = [...nodes].sort((a, b) => {
    const diff = getNodeZIndex(a) - getNodeZIndex(b);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  const idx = asc.findIndex((n) => n.id === targetId);
  if (idx === -1) return nodes;

  let nextIdx = idx;
  if (move === 'up') nextIdx = Math.min(asc.length - 1, idx + 1);
  else if (move === 'down') nextIdx = Math.max(0, idx - 1);
  else if (move === 'top') nextIdx = asc.length - 1;
  else if (move === 'bottom') nextIdx = 0;

  if (nextIdx === idx) return nodes;

  const [item] = asc.splice(idx, 1);
  asc.splice(nextIdx, 0, item);

  const zMap = new Map<string, number>();
  asc.forEach((n, index) => {
    zMap.set(n.id, index + 1);
  });

  return nodes.map((n) => ({
    ...n,
    zIndex: zMap.get(n.id) ?? getNodeZIndex(n),
  }));
}

/**
 * Reorders nodes via drag-and-drop in the top-to-bottom Layers panel.
 * `position: 'before'` places `sourceId` visually above `targetId` (higher zIndex);
 * `position: 'after'` places `sourceId` visually below `targetId` (lower zIndex).
 */
export function reorderLayerByDrop<T extends { id: string; zIndex?: number; type?: string }>(
  nodes: T[],
  sourceId: string,
  targetId: string,
  position: 'before' | 'after'
): T[] {
  if (nodes.length <= 1 || sourceId === targetId) return nodes;
  const desc = sortNodesByLayerOrder(nodes);
  const srcIdx = desc.findIndex((n) => n.id === sourceId);
  const tgtIdx = desc.findIndex((n) => n.id === targetId);
  if (srcIdx === -1 || tgtIdx === -1) return nodes;

  const [item] = desc.splice(srcIdx, 1);
  const adjustedTargetIdx = srcIdx < tgtIdx ? tgtIdx - 1 : tgtIdx;
  const insertIdx = position === 'before' ? adjustedTargetIdx : adjustedTargetIdx + 1;
  desc.splice(insertIdx, 0, item);

  const zMap = new Map<string, number>();
  const total = desc.length;
  desc.forEach((n, index) => {
    zMap.set(n.id, total - index);
  });

  return nodes.map((n) => ({
    ...n,
    zIndex: zMap.get(n.id) ?? getNodeZIndex(n),
  }));
}
