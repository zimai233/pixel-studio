import { describe, expect, it } from 'vitest';
import { clampNormalizedCropRect, computeCroppedDimensions, formatBytesCompact } from './quickImageOps';

describe('quickImageOps', () => {
  it('computes centered aspect-ratio crops accurately', () => {
    expect(computeCroppedDimensions(1600, 900, null)).toEqual({
      sx: 0,
      sy: 0,
      sw: 1600,
      sh: 900,
      outWidth: 1600,
      outHeight: 900,
    });
    expect(computeCroppedDimensions(1600, 900, 1)).toEqual({
      sx: 350,
      sy: 0,
      sw: 900,
      sh: 900,
      outWidth: 900,
      outHeight: 900,
    });
    expect(computeCroppedDimensions(800, 1200, 4 / 3)).toEqual({
      sx: 0,
      sy: 300,
      sw: 800,
      sh: 600,
      outWidth: 800,
      outHeight: 600,
    });
  });

  it('clamps normalized crop rects cleanly', () => {
    expect(clampNormalizedCropRect({ x: -0.2, y: 0.98, width: 1.5, height: 0.01 })).toEqual({
      x: 0,
      y: 0.95,
      width: 1,
      height: 0.05,
    });
  });

  it('formats byte sizes readably', () => {
    expect(formatBytesCompact(512)).toBe('512 B');
    expect(formatBytesCompact(2048)).toBe('2.0 KB');
    expect(formatBytesCompact(1572864)).toBe('1.50 MB');
  });
});
