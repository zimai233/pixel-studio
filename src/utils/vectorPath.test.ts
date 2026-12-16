import { describe, expect, it } from 'vitest';
import { buildSmoothSvgPath, normalizeFreehandPoints } from './vectorPath';

describe('buildSmoothSvgPath', () => {
  it('handles 0, 1, and 2 points cleanly', () => {
    expect(buildSmoothSvgPath([])).toBe('');
    expect(buildSmoothSvgPath([{ x: 10, y: 20 }])).toBe('M 10 20 L 10 20');
    expect(
      buildSmoothSvgPath([
        { x: 0, y: 0 },
        { x: 50, y: 75 },
      ])
    ).toBe('M 0 0 L 50 75');
  });

  it('produces quadratic midpoint curves for 3+ points', () => {
    const d = buildSmoothSvgPath([
      { x: 0, y: 0 },
      { x: 20, y: 40 },
      { x: 60, y: 20 },
      { x: 100, y: 50 },
    ]);
    expect(d).toContain('M 0 0');
    expect(d).toContain(' Q ');
    expect(d.endsWith('L 100 50')).toBe(true);
    expect(d).toBe('M 0 0 Q 20 40 40 30 Q 60 20 80 35 L 100 50');
  });
});

describe('normalizeFreehandPoints', () => {
  it('adds padding around a curve and keeps normalized points inside [0, 100]', () => {
    const res = normalizeFreehandPoints([
      { x: 100, y: 200 },
      { x: 150, y: 230 },
      { x: 200, y: 260 },
    ]);

    expect(res.x).toBe(94);
    expect(res.y).toBe(194);
    expect(res.width).toBe(112);
    expect(res.height).toBe(72);
    for (const pt of res.points) {
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.x).toBeLessThanOrEqual(100);
      expect(pt.y).toBeGreaterThanOrEqual(0);
      expect(pt.y).toBeLessThanOrEqual(100);
    }
  });

  it('centers flat horizontal or vertical strokes when clamped to minSize', () => {
    const flat = normalizeFreehandPoints([
      { x: 100, y: 100 },
      { x: 220, y: 100 },
    ]);

    expect(flat.height).toBe(24);
    expect(flat.y).toBe(88);
    expect(flat.points[0].y).toBe(50);
    expect(flat.points[1].y).toBe(50);
  });

  it('turns a single click into a tiny centered 2-point stroke', () => {
    const dot = normalizeFreehandPoints([{ x: 50, y: 80 }]);
    expect(dot.width).toBe(24);
    expect(dot.height).toBe(24);
    expect(dot.points).toHaveLength(2);
    for (const pt of dot.points) {
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.x).toBeLessThanOrEqual(100);
      expect(pt.y).toBeGreaterThanOrEqual(0);
      expect(pt.y).toBeLessThanOrEqual(100);
    }
  });
});
