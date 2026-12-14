import { describe, expect, it } from 'vitest';
import {
  applyMaskBoolean,
  buildRefinedRGBA,
  decontaminateEdges,
  featherMask,
  guidedFilterMask,
  morphMask,
} from './maskAlgorithms';

describe('maskAlgorithms', () => {
  it('applyMaskBoolean handles replace, union, and subtract', () => {
    const a = new Uint8ClampedArray([255, 200, 50, 0]);
    const b = new Uint8ClampedArray([100, 250, 120, 80]);

    expect(Array.from(applyMaskBoolean(a, b, 'replace'))).toEqual([100, 250, 120, 80]);
    expect(Array.from(applyMaskBoolean(a, b, 'union'))).toEqual([255, 250, 120, 80]);
    expect(Array.from(applyMaskBoolean(a, b, 'subtract'))).toEqual([155, 0, 0, 0]);
  });

  it('morphMask dilates and erodes a 5x5 mask', () => {
    const w = 5;
    const h = 5;
    const mask = new Uint8ClampedArray(w * h).fill(0);
    mask[2 * w + 2] = 255;

    const dilated = morphMask(mask, w, h, 1);
    expect(dilated[1 * w + 1]).toBe(255);
    expect(dilated[0]).toBe(0);

    const eroded = morphMask(dilated, w, h, -1);
    expect(eroded[1 * w + 1]).toBe(0);
    expect(eroded[2 * w + 2]).toBe(255);
  });

  it('guidedFilterMask and featherMask preserve bounds [0, 255]', () => {
    const w = 6;
    const h = 6;
    const rgba = new Uint8ClampedArray(w * h * 4).fill(128);
    const mask = new Uint8ClampedArray(w * h).fill(0);
    for (let y = 2; y < 4; y++) {
      for (let x = 2; x < 4; x++) {
        mask[y * w + x] = 255;
      }
    }

    const guided = guidedFilterMask(rgba, mask, w, h, 1);
    expect(guided.length).toBe(w * h);
    expect(Math.min(...guided)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...guided)).toBeLessThanOrEqual(255);

    const feathered = featherMask(mask, w, h, 1);
    expect(feathered[2 * w + 2]).toBeLessThan(255);
    expect(feathered[2 * w + 2]).toBeGreaterThan(0);
  });

  it('decontaminateEdges and buildRefinedRGBA produce valid RGBA', () => {
    const w = 4;
    const h = 4;
    const rgba = new Uint8ClampedArray(w * h * 4).fill(200);
    const mask = new Uint8ClampedArray(w * h).fill(255);
    mask[0] = 128; // semi-transparent edge pixel

    const decon = decontaminateEdges(rgba, mask, w, h, 50);
    expect(decon.length).toBe(w * h * 4);

    const { rgba: out, refinedMask } = buildRefinedRGBA(rgba, mask, w, h, {
      morphRadius: 0,
      guidedFilterRadius: 1,
      featherRadius: 0,
      decontaminate: 30,
    });
    expect(out.length).toBe(w * h * 4);
    expect(refinedMask.length).toBe(w * h);
  });
});
