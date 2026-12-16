import { describe, expect, it } from 'vitest';
import {
  computeAlignedPositions,
  computeAutoGridLayout,
  computeDerivedNodePosition,
  computeDisplaySize,
  computeRowAlignLayout,
} from './canvasLayout';

describe('canvasLayout', () => {
  it('scales large images down while preserving aspect ratio', () => {
    expect(computeDisplaySize(1920, 1080, 360)).toEqual({ width: 360, height: 203 });
    expect(computeDisplaySize(240, 240, 360)).toEqual({ width: 240, height: 240 });
    expect(computeDisplaySize(60, 60, 360, 120)).toEqual({ width: 120, height: 120 });
  });

  it('places derived nodes to the right and avoids overlapping existing nodes', () => {
    const first = computeDerivedNodePosition({ x: 100, y: 100 }, { width: 300, height: 240 }, []);
    expect(first).toEqual({ x: 472, y: 100 });

    const second = computeDerivedNodePosition({ x: 100, y: 100 }, { width: 300, height: 240 }, [first]);
    expect(second.x).toBe(472);
    expect(second.y).toBeGreaterThan(100);
  });

  it('computes grid layout for multiple nodes', () => {
    const layout = computeAutoGridLayout(
      [
        { id: 'a', position: { x: 0, y: 0 }, width: 200, height: 150 },
        { id: 'b', position: { x: 50, y: 20 }, width: 220, height: 180 },
        { id: 'c', position: { x: 90, y: 80 }, width: 180, height: 160 },
      ],
      { columns: 2, gapX: 40, gapY: 50, origin: { x: 10, y: 20 } }
    );

    expect(layout.a).toEqual({ x: 10, y: 20 });
    expect(layout.b).toEqual({ x: 250, y: 20 });
    expect(layout.c).toEqual({ x: 10, y: 250 });
  });

  it('aligns selected nodes into a clean horizontal row', () => {
    const layout = computeRowAlignLayout(
      [
        { id: 'b', position: { x: 400, y: 200 }, width: 200, height: 100 },
        { id: 'a', position: { x: 100, y: 100 }, width: 150, height: 100 },
      ],
      50
    );

    expect(layout.a).toEqual({ x: 100, y: 150 });
    expect(layout.b).toEqual({ x: 300, y: 150 });
  });

  it('aligns multi-selected nodes in all 6 Figma directions', () => {
    const sample = [
      { id: 'a', position: { x: 0, y: 20 }, width: 100, height: 40 },
      { id: 'b', position: { x: 100, y: 80 }, width: 200, height: 80 },
    ];
    // Bounding box: x [0..300], y [20..160]
    expect(computeAlignedPositions(sample, 'left')).toEqual({
      a: { x: 0, y: 20 },
      b: { x: 0, y: 80 },
    });
    expect(computeAlignedPositions(sample, 'center-x')).toEqual({
      a: { x: 100, y: 20 },
      b: { x: 50, y: 80 },
    });
    expect(computeAlignedPositions(sample, 'right')).toEqual({
      a: { x: 200, y: 20 },
      b: { x: 100, y: 80 },
    });
    expect(computeAlignedPositions(sample, 'top')).toEqual({
      a: { x: 0, y: 20 },
      b: { x: 100, y: 20 },
    });
    expect(computeAlignedPositions(sample, 'center-y')).toEqual({
      a: { x: 0, y: 70 },
      b: { x: 100, y: 50 },
    });
    expect(computeAlignedPositions(sample, 'bottom')).toEqual({
      a: { x: 0, y: 120 },
      b: { x: 100, y: 80 },
    });
  });
});
