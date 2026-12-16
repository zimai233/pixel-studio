import { describe, expect, it } from 'vitest';
import {
  getNextLayerZIndex,
  reorderLayerByDrop,
  reorderLayerZIndex,
  sortNodesByLayerOrder,
} from './canvasLayers';

describe('canvasLayers', () => {
  it('sorts highest zIndex first for layers panel', () => {
    const sorted = sortNodesByLayerOrder([
      { id: 'bg', type: 'artboardNode', zIndex: 0 },
      { id: 'img1', type: 'imageNode', zIndex: 10 },
      { id: 'vec1', type: 'vectorNode', zIndex: 15 },
    ]);
    expect(sorted.map((n) => n.id)).toEqual(['vec1', 'img1', 'bg']);
  });

  it('reorders layer zIndex up, down, top, bottom cleanly', () => {
    const base = [
      { id: 'a', zIndex: 1 },
      { id: 'b', zIndex: 2 },
      { id: 'c', zIndex: 3 },
    ];

    const movedUp = reorderLayerZIndex(base, 'a', 'up');
    expect(sortNodesByLayerOrder(movedUp).map((n) => n.id)).toEqual(['c', 'a', 'b']);

    const movedTop = reorderLayerZIndex(base, 'a', 'top');
    expect(sortNodesByLayerOrder(movedTop).map((n) => n.id)).toEqual(['a', 'c', 'b']);

    const movedBottom = reorderLayerZIndex(base, 'c', 'bottom');
    expect(sortNodesByLayerOrder(movedBottom).map((n) => n.id)).toEqual(['b', 'a', 'c']);
  });

  it('assigns artboards low zIndex and regular layers >= 10', () => {
    expect(getNextLayerZIndex([], true)).toBe(0);
    expect(getNextLayerZIndex([{ type: 'artboardNode', zIndex: 0 }], false)).toBe(10);
    expect(getNextLayerZIndex([{ type: 'imageNode', zIndex: 14 }], false)).toBe(15);
  });

  it('reorders layers via drag-and-drop before/after target', () => {
    const base = [
      { id: 'top', zIndex: 30 },
      { id: 'mid', zIndex: 20 },
      { id: 'bot', zIndex: 10 },
    ];
    // Drag bottom above top
    const d1 = reorderLayerByDrop(base, 'bot', 'top', 'before');
    expect(sortNodesByLayerOrder(d1).map((n) => n.id)).toEqual(['bot', 'top', 'mid']);

    // Drag top below bot
    const d2 = reorderLayerByDrop(base, 'top', 'bot', 'after');
    expect(sortNodesByLayerOrder(d2).map((n) => n.id)).toEqual(['mid', 'bot', 'top']);
  });
});
