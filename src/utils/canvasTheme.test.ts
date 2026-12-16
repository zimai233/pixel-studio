import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CANVAS_BG,
  computeDotColorForBg,
  getRelativeLuminance,
  isValidHexColor,
  loadCanvasTheme,
  loadCustomCanvasBg,
  normalizeHexColor,
} from './canvasTheme';

describe('canvasTheme', () => {
  it('defaults to light theme and null custom canvas background', () => {
    expect(DEFAULT_CANVAS_BG.light).toBe('#f5f5f5');
    expect(DEFAULT_CANVAS_BG.dark).toBe('#1e1e1e');
    expect(loadCanvasTheme()).toBe('light');
    expect(loadCustomCanvasBg()).toBeNull();
  });

  it('validates and normalizes hex colors', () => {
    expect(isValidHexColor('#ffffff')).toBe(true);
    expect(isValidHexColor('#fff')).toBe(false);
    expect(normalizeHexColor('#ABC')).toBe('#aabbcc');
    expect(normalizeHexColor('#123456')).toBe('#123456');
    expect(normalizeHexColor('red')).toBeNull();
  });

  it('computes legible dot colors for light and dark canvas backgrounds', () => {
    expect(getRelativeLuminance('#ffffff')).toBeCloseTo(1, 2);
    expect(getRelativeLuminance('#000000')).toBeCloseTo(0, 2);
    expect(computeDotColorForBg('#f5f5f5')).toBe('#d4d4d4');
    expect(computeDotColorForBg('#1e1e1e')).toBe('#333333');
  });
});
