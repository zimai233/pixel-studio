import { describe, expect, it } from 'vitest';
import { computeRelativeBounds, rectsIntersect } from './artboardExport';

describe('artboardExport', () => {
  it('detects intersection between child nodes and artboards', () => {
    const artboard = { x: 100, y: 100, width: 500, height: 400 };
    expect(rectsIntersect({ x: 150, y: 150, width: 100, height: 100 }, artboard)).toBe(true);
    expect(rectsIntersect({ x: 50, y: 50, width: 80, height: 80 }, artboard)).toBe(true);
    expect(rectsIntersect({ x: 700, y: 200, width: 100, height: 100 }, artboard)).toBe(false);
  });

  it('computes relative coordinates inside an artboard', () => {
    const rel = computeRelativeBounds(
      { x: 220, y: 180, width: 160, height: 90 },
      { x: 100, y: 100, width: 500, height: 400 }
    );
    expect(rel).toEqual({ x: 120, y: 80, width: 160, height: 90 });
  });
});
