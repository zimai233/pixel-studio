import type { CSSProperties } from 'react';
import type { CanvasImageNodeData } from '../types/canvas';
import { decodeFileToImage } from './quickImageOps';

export interface StyledImageCss {
  wrapperStyle: CSSProperties;
  frameStyle: CSSProperties;
  imgStyle: CSSProperties;
}

/**
 * Converts a 3-digit or 6-digit hex color to an rgba() CSS string.
 */
export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(0, 0, 0, ${Math.min(1, Math.max(0, alpha))})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const clampedA = Math.min(1, Math.max(0, Number(alpha.toFixed(3))));
  return `rgba(${r}, ${g}, ${b}, ${clampedA})`;
}

/**
 * Computes Figma-style inline CSS properties for a CanvasImageNode.
 * Keeps background strictly transparent unless Fill is explicitly active.
 */
export function buildImageNodeCssStyles(data: Partial<CanvasImageNodeData>): StyledImageCss {
  const opacity = data.opacity !== undefined ? Math.min(1, Math.max(0, data.opacity)) : 1;
  const rotation = data.rotation ?? 0;
  const flipH = Boolean(data.flipH);
  const flipV = Boolean(data.flipV);
  const cornerRadius = Math.max(0, data.cornerRadius ?? 0);
  const blendMode = data.blendMode ?? 'normal';
  const fitMode = data.fitMode ?? 'contain';

  const hasFill = Boolean(
    data.fillVisible !== false && data.fill && data.fill !== 'transparent'
  );
  const hasStroke = Boolean(
    data.strokeVisible !== false &&
      data.stroke &&
      data.stroke !== 'transparent' &&
      (data.strokeWidth ?? 0) > 0
  );
  const strokeWidth = hasStroke ? Math.max(0, data.strokeWidth ?? 2) : 0;
  const strokeStyle = data.strokeStyle ?? 'solid';
  const strokeAlign = data.strokeAlign ?? 'inside';

  const transforms: string[] = [];
  if (rotation !== 0) transforms.push(`rotate(${rotation}deg)`);
  if (flipH || flipV) transforms.push(`scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`);

  const filters: string[] = [];
  if (data.shadowEnabled) {
    const sx = data.shadowX ?? 0;
    const sy = data.shadowY ?? 10;
    const sBlur = Math.max(0, data.shadowBlur ?? 24);
    const sColor = hexToRgba(data.shadowColor ?? '#000000', data.shadowOpacity ?? 0.25);
    filters.push(`drop-shadow(${sx}px ${sy}px ${sBlur}px ${sColor})`);
  }
  const blur = Math.max(0, data.blur ?? 0);
  if (blur > 0) {
    filters.push(`blur(${blur}px)`);
  }

  const wrapperStyle: CSSProperties = {
    opacity,
    mixBlendMode: blendMode !== 'normal' ? blendMode : undefined,
    transform: transforms.length > 0 ? transforms.join(' ') : undefined,
    filter: filters.length > 0 ? filters.join(' ') : undefined,
  };

  const frameStyle: CSSProperties = {
    borderRadius: cornerRadius > 0 ? `${cornerRadius}px` : undefined,
    backgroundColor: hasFill ? data.fill : undefined,
  };

  if (hasStroke && strokeWidth > 0) {
    if (strokeAlign === 'inside') {
      frameStyle.border = `${strokeWidth}px ${strokeStyle} ${data.stroke}`;
      frameStyle.boxSizing = 'border-box';
    } else if (strokeAlign === 'outside') {
      frameStyle.outline = `${strokeWidth}px ${strokeStyle} ${data.stroke}`;
      frameStyle.outlineOffset = '0px';
    } else {
      frameStyle.border = `${strokeWidth / 2}px ${strokeStyle} ${data.stroke}`;
      frameStyle.outline = `${strokeWidth / 2}px ${strokeStyle} ${data.stroke}`;
      frameStyle.boxSizing = 'border-box';
    }
  }

  const imgStyle: CSSProperties = {
    objectFit: fitMode,
  };

  return { wrapperStyle, frameStyle, imgStyle };
}

/**
 * Draws an image node onto Canvas2D honoring Figma Fill, Stroke, Corner Radius,
 * Rotation, Flip, Opacity, Blend Mode, Drop Shadow, Blur, and Image Fit Mode.
 */
export function drawStyledImageOnCanvas(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  rect: { x: number; y: number; width: number; height: number },
  data: Partial<CanvasImageNodeData>
): void {
  const opacity = data.opacity !== undefined ? Math.min(1, Math.max(0, data.opacity)) : 1;
  if (opacity <= 0) return;

  const rotation = data.rotation ?? 0;
  const flipH = Boolean(data.flipH);
  const flipV = Boolean(data.flipV);
  const cornerRadius = Math.max(0, data.cornerRadius ?? 0);
  const blendMode = data.blendMode ?? 'normal';
  const fitMode = data.fitMode ?? 'contain';

  const hasFill = Boolean(
    data.fillVisible !== false && data.fill && data.fill !== 'transparent'
  );
  const hasStroke = Boolean(
    data.strokeVisible !== false &&
      data.stroke &&
      data.stroke !== 'transparent' &&
      (data.strokeWidth ?? 0) > 0
  );
  const strokeWidth = hasStroke ? Math.max(0, data.strokeWidth ?? 2) : 0;
  const strokeStyle = data.strokeStyle ?? 'solid';
  const strokeAlign = data.strokeAlign ?? 'inside';

  ctx.save();
  ctx.globalAlpha *= opacity;
  if (blendMode !== 'normal') {
    ctx.globalCompositeOperation = blendMode;
  }

  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  ctx.translate(cx, cy);
  if (rotation !== 0) ctx.rotate((rotation * Math.PI) / 180);
  if (flipH || flipV) ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);

  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const lx = -hw;
  const ly = -hh;

  const filters: string[] = [];
  if (data.shadowEnabled) {
    const sx = data.shadowX ?? 0;
    const sy = data.shadowY ?? 10;
    const sBlur = Math.max(0, data.shadowBlur ?? 24);
    const sColor = hexToRgba(data.shadowColor ?? '#000000', data.shadowOpacity ?? 0.25);
    filters.push(`drop-shadow(${sx}px ${sy}px ${sBlur}px ${sColor})`);
  }
  const blur = Math.max(0, data.blur ?? 0);
  if (blur > 0) {
    filters.push(`blur(${blur}px)`);
  }
  if (filters.length > 0) {
    ctx.filter = filters.join(' ');
  }

  const traceBox = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    if (r > 0 && typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    } else {
      ctx.rect(x, y, w, h);
    }
  };

  ctx.save();
  traceBox(lx, ly, rect.width, rect.height, cornerRadius);
  ctx.clip();

  if (hasFill && data.fill) {
    ctx.fillStyle = data.fill;
    ctx.fillRect(lx, ly, rect.width, rect.height);
  }

  const imgAspect = img.width / Math.max(1, img.height);
  const boxAspect = rect.width / Math.max(1, rect.height);
  let dx = lx;
  let dy = ly;
  let dw = rect.width;
  let dh = rect.height;

  if (fitMode === 'contain') {
    if (imgAspect > boxAspect) {
      dh = rect.width / imgAspect;
      dy += (rect.height - dh) / 2;
    } else {
      dw = rect.height * imgAspect;
      dx += (rect.width - dw) / 2;
    }
  } else if (fitMode === 'cover') {
    if (imgAspect > boxAspect) {
      dw = rect.height * imgAspect;
      dx += (rect.width - dw) / 2;
    } else {
      dh = rect.width / imgAspect;
      dy += (rect.height - dh) / 2;
    }
  }

  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  if (hasStroke && strokeWidth > 0 && data.stroke) {
    ctx.save();
    ctx.filter = 'none';
    ctx.strokeStyle = data.stroke;
    ctx.lineWidth = strokeWidth;
    if (strokeStyle === 'dashed') {
      ctx.setLineDash([strokeWidth * 3, strokeWidth * 2]);
    } else if (strokeStyle === 'dotted') {
      ctx.setLineDash([strokeWidth, strokeWidth * 1.5]);
      ctx.lineCap = 'round';
    }

    const offset =
      strokeAlign === 'inside'
        ? strokeWidth / 2
        : strokeAlign === 'outside'
          ? -strokeWidth / 2
          : 0;
    const sw = Math.max(1, rect.width - offset * 2);
    const sh = Math.max(1, rect.height - offset * 2);
    const sr = Math.max(0, cornerRadius - offset);
    traceBox(lx + offset, ly + offset, sw, sh, sr);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

export async function exportStyledImageNode(
  node: {
    data: CanvasImageNodeData;
    width?: number;
    height?: number;
    style?: { width?: number | string; height?: number | string };
  },
  options: { scale: 1 | 2 | 3; format: 'png' | 'jpeg' | 'webp' }
): Promise<File> {
  const img = await decodeFileToImage(node.data.file);
  const w = Math.max(1, Math.round(Number(node.style?.width ?? node.width ?? img.width) || img.width));
  const h = Math.max(1, Math.round(Number(node.style?.height ?? node.height ?? img.height) || img.height));
  const safeScale = Math.min(3, Math.max(1, options.scale));

  const extraMargin =
    (node.data.strokeAlign === 'outside' && node.data.strokeVisible !== false
      ? Math.max(0, node.data.strokeWidth ?? 0)
      : 0) +
    (node.data.shadowEnabled
      ? Math.max(0, (node.data.shadowBlur ?? 24) + Math.max(Math.abs(node.data.shadowX ?? 0), Math.abs(node.data.shadowY ?? 10)))
      : 0);

  const canvasW = Math.max(1, Math.round((w + extraMargin * 2) * safeScale));
  const canvasH = Math.max(1, Math.round((h + extraMargin * 2) * safeScale));

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建导出画布');

  ctx.save();
  ctx.scale(safeScale, safeScale);
  if (options.format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w + extraMargin * 2, h + extraMargin * 2);
  }
  drawStyledImageOnCanvas(ctx, img, { x: extraMargin, y: extraMargin, width: w, height: h }, node.data);
  ctx.restore();

  const mime =
    options.format === 'jpeg'
      ? 'image/jpeg'
      : options.format === 'webp'
        ? 'image/webp'
        : 'image/png';
  const ext = options.format === 'jpeg' ? 'jpg' : options.format;
  const quality = options.format === 'png' ? undefined : 0.92;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('导出图片失败'))),
      mime,
      quality
    );
  });

  const safeTitle = (node.data.title || 'image').replace(/[^\w\u4e00-\u9fa5-]+/g, '-');
  return new File([blob], `${safeTitle}@${safeScale}x.${ext}`, { type: mime });
}
