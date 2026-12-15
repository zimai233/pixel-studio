import { describe, expect, it } from 'vitest';
import {
  computeEffectiveRect,
  computePresetRect,
  computeSnappedMove,
  computeSnappedResize,
} from './mockupMath';

describe('mockupMath', () => {
  it('computeEffectiveRect centers scale and applies normalized offset', () => {
    const res = computeEffectiveRect({ x: 0, y: 0, w: 1, h: 1 }, 0.5, 10, -20);
    expect(res.w).toBeCloseTo(0.5);
    expect(res.h).toBeCloseTo(0.5);
    expect(res.x).toBeCloseTo(0.35);
    expect(res.y).toBeCloseTo(0.05);
  });

  it('computePresetRect covers and contains landscape image inside portrait screen', () => {
    const cover = computePresetRect(1600, 900, 0.5, 'cover');
    expect(cover.h).toBeCloseTo(1);
    expect(cover.w).toBeGreaterThan(1);
    expect(cover.x).toBeLessThan(0);

    const contain = computePresetRect(1600, 900, 0.5, 'contain');
    expect(contain.w).toBeCloseTo(1);
    expect(contain.h).toBeLessThan(1);
    expect(contain.y).toBeGreaterThan(0);
  });

  it('computeSnappedMove snaps to edges and center within tolerance', () => {
    const snappedLeft = computeSnappedMove({ x: 0.05, y: 0.2, w: 0.6, h: 0.6 }, -0.04, 0.005, 0.03, 0.03);
    expect(snappedLeft.rect.x).toBeCloseTo(0);
    expect(snappedLeft.guides.x).toContain(0);
    expect(snappedLeft.guides.y).toContain(0.5);

    const unsnapped = computeSnappedMove({ x: 0.1, y: 0.1, w: 0.4, h: 0.4 }, 0.05, 0.05, 0, 0);
    expect(unsnapped.rect.x).toBeCloseTo(0.15);
    expect(unsnapped.guides.x).toEqual([]);
  });

  it('computeSnappedResize snaps dragged corner edges and respects aspect lock', () => {
    const se = computeSnappedResize('se', { x: 0, y: 0, w: 0.8, h: 0.8 }, 0.19, 0.18, 0.03, 0.03, null);
    expect(se.rect.w).toBeCloseTo(1);
    expect(se.rect.h).toBeCloseTo(1);
    expect(se.guides.x).toContain(1);
    expect(se.guides.y).toContain(1);

    const locked = computeSnappedResize('se', { x: 0, y: 0, w: 0.5, h: 1 }, 0.49, 0, 0.03, 0.03, 2);
    expect(locked.rect.w).toBeCloseTo(1);
    expect(locked.rect.h).toBeCloseTo(2);
  });
});
