import { describe, expect, it } from 'vitest';
import {
  computeAxisConstrainedPoint,
  computeFigmaDrawLine,
  computeFigmaDrawRect,
  computeFigmaResize,
  resolveFigmaOpacityShortcut,
} from './figmaModifiers';

describe('computeFigmaResize', () => {
  const base = { x: 100, y: 100, width: 200, height: 100 };

  it('performs free corner resize pinning the opposite corner', () => {
    const res = computeFigmaResize(base, 'se', { dx: 50, dy: -20 }, {
      minWidth: 24,
      minHeight: 24,
      keepAspectRatio: false,
      fromCenter: false,
    });
    expect(res).toEqual({ x: 100, y: 100, width: 250, height: 80 });
  });

  it('preserves aspect ratio when Shift is held on corners and edges', () => {
    const corner = computeFigmaResize(base, 'nw', { dx: -40, dy: -5 }, {
      minWidth: 24,
      minHeight: 24,
      keepAspectRatio: true,
      fromCenter: false,
    });
    // Width grew 200->240 (1.2x) so height scales 100->120, bottom-right pinned at (300, 200)
    expect(corner).toEqual({ x: 60, y: 80, width: 240, height: 120 });

    const edge = computeFigmaResize(base, 'e', { dx: 100, dy: 0 }, {
      minWidth: 24,
      minHeight: 24,
      keepAspectRatio: true,
      fromCenter: false,
    });
    // Width 200->300 (1.5x), height 100->150 centered around y=150 -> y=75
    expect(edge).toEqual({ x: 100, y: 75, width: 300, height: 150 });
  });

  it('scales symmetrically from center when Alt is held, and proportionally with Shift+Alt', () => {
    const centerOnly = computeFigmaResize(base, 'se', { dx: 20, dy: 10 }, {
      minWidth: 24,
      minHeight: 24,
      keepAspectRatio: false,
      fromCenter: true,
    });
    // Center is (200, 150); width 200+40=240, height 100+20=120
    expect(centerOnly).toEqual({ x: 80, y: 90, width: 240, height: 120 });

    const both = computeFigmaResize(base, 'se', { dx: 50, dy: 5 }, {
      minWidth: 24,
      minHeight: 24,
      keepAspectRatio: true,
      fromCenter: true,
    });
    // Width 200+100=300 (1.5x), height 100->150, center stays (200, 150)
    expect(both).toEqual({ x: 50, y: 75, width: 300, height: 150 });
  });
});

describe('computeFigmaDrawRect & computeFigmaDrawLine', () => {
  it('constrains Shift to square and Alt to centered rect', () => {
    const sq = computeFigmaDrawRect({ x: 100, y: 100 }, { x: 160, y: 130 }, {
      shiftKey: true,
      altKey: false,
    });
    expect(sq).toEqual({ x: 100, y: 100, width: 60, height: 60 });

    const centeredSq = computeFigmaDrawRect({ x: 100, y: 100 }, { x: 70, y: 80 }, {
      shiftKey: true,
      altKey: true,
    });
    expect(centeredSq).toEqual({ x: 70, y: 70, width: 60, height: 60 });
  });

  it('snaps line to 45-degree increments with Shift and mirrors with Alt', () => {
    const snapped = computeFigmaDrawLine({ x: 0, y: 0 }, { x: 100, y: 8 }, {
      shiftKey: true,
      altKey: false,
    });
    expect(Math.round(snapped.end.y)).toBe(0);
    expect(snapped.end.x).toBeGreaterThan(100);

    const mirrored = computeFigmaDrawLine({ x: 50, y: 50 }, { x: 80, y: 50 }, {
      shiftKey: false,
      altKey: true,
    });
    expect(mirrored).toEqual({ start: { x: 20, y: 50 }, end: { x: 80, y: 50 } });
  });
});

describe('computeAxisConstrainedPoint & resolveFigmaOpacityShortcut', () => {
  it('locks drag movement to dominant axis', () => {
    expect(computeAxisConstrainedPoint({ x: 10, y: 20 }, { x: 55, y: 32 })).toEqual({ x: 55, y: 20 });
    expect(computeAxisConstrainedPoint({ x: 10, y: 20 }, { x: 18, y: 90 })).toEqual({ x: 10, y: 90 });
  });

  it('handles single-digit and rapid double-digit Figma opacity presses', () => {
    const p1 = resolveFigmaOpacityShortcut(4, null, 999);
    expect(p1).toEqual({ opacity: 0.4, nextPrevDigit: 4 });

    const p2 = resolveFigmaOpacityShortcut(5, p1.nextPrevDigit, 180);
    expect(p2).toEqual({ opacity: 0.45, nextPrevDigit: null });

    const p0 = resolveFigmaOpacityShortcut(0, null, 999);
    expect(p0).toEqual({ opacity: 1, nextPrevDigit: 0 });
  });
});
