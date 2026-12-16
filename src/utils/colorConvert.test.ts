import { describe, expect, it } from 'vitest';
import {
  formatHexDisplay,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  hsvToRgb,
  normalizeHex,
  rgbToHex,
  rgbToHsv,
} from './colorConvert';

describe('colorConvert', () => {
  it('normalizes 3-digit and 6-digit hex colors', () => {
    expect(normalizeHex('abc')).toBe('#aabbcc');
    expect(normalizeHex('#F0A')).toBe('#ff00aa');
    expect(normalizeHex(' #0D99FF ')).toBe('#0d99ff');
    expect(normalizeHex('transparent')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
  });

  it('converts between hex and rgb accurately', () => {
    expect(hexToRgb('#0d99ff')).toEqual({ r: 13, g: 153, b: 255 });
    expect(rgbToHex({ r: 13, g: 153, b: 255 })).toBe('#0d99ff');
    expect(hexToRgb('xyz')).toBeNull();
  });

  it('converts primary colors between rgb and hsv cleanly', () => {
    expect(rgbToHsv({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 100, v: 100 });
    expect(rgbToHsv({ r: 0, g: 255, b: 0 })).toEqual({ h: 120, s: 100, v: 100 });
    expect(rgbToHsv({ r: 0, g: 0, b: 255 })).toEqual({ h: 240, s: 100, v: 100 });
    expect(hsvToRgb({ h: 0, s: 100, v: 100 })).toEqual({ r: 255, g: 0, b: 0 });
    expect(hsvToRgb({ h: 240, s: 100, v: 100 })).toEqual({ r: 0, g: 0, b: 255 });
  });

  it('round-trips representative hex values via hsv', () => {
    for (const hex of ['#0d99ff', '#14ae5c', '#f24822', '#ffffff', '#000000', '#383838']) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
  });

  it('formats hex values for compact Figma display without leading hash', () => {
    expect(formatHexDisplay('#0d99ff')).toBe('0D99FF');
    expect(formatHexDisplay('#abc')).toBe('AABBCC');
    expect(formatHexDisplay('transparent')).toBe('TRANSPARENT');
  });
});
