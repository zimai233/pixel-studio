import { describe, expect, it } from 'vitest';
import { enhance } from './enhance';
import { solidMatte } from './solidMatte';
import { buildRefinedRGBA } from './maskAlgorithms';

describe('local retouching', () => {
  it('keeps white details enclosed by the subject', () => {
    const pixels = new Uint8ClampedArray(5 * 5 * 4).fill(255);
    for (const i of [6, 7, 8, 11, 13, 16, 17, 18]) pixels[4 * i] = 0;
    const mask = solidMatte(pixels, 5, 5, 30);
    expect(mask[0]).toBe(0);
    expect(mask[12]).toBe(255);
    expect(mask[17]).toBe(255);
    expect(mask[24]).toBe(0);
  });

  it('preserves source transparency while matting and sharpening', () => {
    const pixels = new Uint8ClampedArray([30, 20, 10, 0, 5, 10, 10, 128]);
    const mask = new Uint8ClampedArray([255, 128]);
    const { rgba } = buildRefinedRGBA(pixels, mask, 2, 1, {
      guidedFilterRadius: 0, morphRadius: 0, featherRadius: 0, decontaminate: 0,
    });
    expect(rgba[3]).toBe(0);
    expect(rgba[7]).toBe(64);
    expect(enhance(pixels, 2, 1, 100, 100)).toEqual(pixels);
  });

  it('smooths small noise and increases edge contrast without changing flat colors', () => {
    const pixels = Uint8ClampedArray.from([50, 50, 58, 50, 50, 120, 120, 120]
      .flatMap(value => [value, value, value, 255]));
    const softened = enhance(pixels, 8, 1, 90, 0);
    const sharp = enhance(pixels, 8, 1, 0, 70);
    expect(softened[8]).toBeLessThan(58);
    expect(sharp[20] - sharp[16]).toBeGreaterThan(70);
    expect(sharp[28]).toBe(120);
  });
});
