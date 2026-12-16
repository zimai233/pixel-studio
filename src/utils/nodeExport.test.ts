import { describe, expect, it } from 'vitest';
import { buildImageNodeCssStyles, hexToRgba } from './nodeExport';

describe('hexToRgba', () => {
  it('converts 3-digit and 6-digit hex colors cleanly', () => {
    expect(hexToRgba('#0d99ff', 0.5)).toBe('rgba(13, 153, 255, 0.5)');
    expect(hexToRgba('#000', 0.25)).toBe('rgba(0, 0, 0, 0.25)');
  });
});

describe('buildImageNodeCssStyles', () => {
  it('leaves background and borders undefined by default for transparent images', () => {
    const css = buildImageNodeCssStyles({});
    expect(css.wrapperStyle.opacity).toBe(1);
    expect(css.wrapperStyle.transform).toBeUndefined();
    expect(css.wrapperStyle.filter).toBeUndefined();
    expect(css.frameStyle.backgroundColor).toBeUndefined();
    expect(css.frameStyle.border).toBeUndefined();
    expect(css.frameStyle.outline).toBeUndefined();
    expect(css.imgStyle.objectFit).toBe('contain');
  });

  it('builds Figma Fill, Stroke (inside/outside), Transform, and Effects styles', () => {
    const css = buildImageNodeCssStyles({
      opacity: 0.85,
      rotation: 15,
      flipH: true,
      cornerRadius: 16,
      blendMode: 'multiply',
      fitMode: 'cover',
      fill: '#ffffff',
      fillVisible: true,
      stroke: '#0d99ff',
      strokeWidth: 4,
      strokeStyle: 'dashed',
      strokeAlign: 'inside',
      strokeVisible: true,
      shadowEnabled: true,
      shadowX: 2,
      shadowY: 8,
      shadowBlur: 20,
      shadowColor: '#000000',
      shadowOpacity: 0.3,
      blur: 2,
    });

    expect(css.wrapperStyle.opacity).toBe(0.85);
    expect(css.wrapperStyle.mixBlendMode).toBe('multiply');
    expect(css.wrapperStyle.transform).toBe('rotate(15deg) scale(-1, 1)');
    expect(css.wrapperStyle.filter).toContain('drop-shadow(2px 8px 20px rgba(0, 0, 0, 0.3))');
    expect(css.wrapperStyle.filter).toContain('blur(2px)');
    expect(css.frameStyle.borderRadius).toBe('16px');
    expect(css.frameStyle.backgroundColor).toBe('#ffffff');
    expect(css.frameStyle.border).toBe('4px dashed #0d99ff');
    expect(css.imgStyle.objectFit).toBe('cover');

    const outsideStroke = buildImageNodeCssStyles({
      stroke: '#f24822',
      strokeWidth: 3,
      strokeAlign: 'outside',
      strokeVisible: true,
    });
    expect(outsideStroke.frameStyle.outline).toBe('3px solid #f24822');
  });
});
