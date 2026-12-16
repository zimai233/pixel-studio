import JSZip from 'jszip';
import type { NormalizedCropRect } from '../types/canvas';

export type QuickCropRatioId = 'original' | '1:1' | '4:3' | '16:9' | '9:16';

export const QUICK_CROP_RATIOS: Array<{ id: QuickCropRatioId; label: string; ratio: number | null }> = [
  { id: 'original', label: '原比例', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

export type QuickCollageLayout = 'horizontal' | 'vertical' | 'grid2' | 'grid3';

export interface QuickTransformOptions {
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  cropRatio: QuickCropRatioId;
  cornerRadiusPct: number;
  watermarkText: string;
  watermarkOpacity: number;
}

export function computeCroppedDimensions(
  width: number,
  height: number,
  ratio: number | null
): { sx: number; sy: number; sw: number; sh: number; outWidth: number; outHeight: number } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (!ratio || ratio <= 0) {
    return { sx: 0, sy: 0, sw: w, sh: h, outWidth: w, outHeight: h };
  }
  const currentRatio = w / h;
  let sw = w;
  let sh = h;
  let sx = 0;
  let sy = 0;
  if (currentRatio > ratio) {
    sw = Math.max(1, Math.round(h * ratio));
    sx = Math.round((w - sw) / 2);
  } else if (currentRatio < ratio) {
    sh = Math.max(1, Math.round(w / ratio));
    sy = Math.round((h - sh) / 2);
  }
  return { sx, sy, sw, sh, outWidth: sw, outHeight: sh };
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function decodeFileToImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`无法解码图片：${file.name}`));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function decodeFileToRgba(
  file: File,
  maxWidth = 0,
  flattenWhite = false
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number }> {
  const img = await decodeFileToImage(file);
  const scale = maxWidth > 0 && img.width > maxWidth ? maxWidth / img.width : 1;
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建像素画布');
  if (flattenWhite) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);
  return {
    rgba: new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data),
    width,
    height,
  };
}

export async function extractPaletteHex(file: File, count = 5): Promise<string[]> {
  const img = await decodeFileToImage(file);
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, 48, 48);
  const data = ctx.getImageData(0, 0, 48, 48).data;
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = Math.round(data[i] / 32) * 32;
    const g = Math.round(data[i + 1] / 32) * 32;
    const b = Math.round(data[i + 2] / 32) * 32;
    const key = `${r},${g},${b}`;
    const entry = buckets.get(key);
    if (entry) {
      entry.count += 1;
      entry.r += data[i];
      entry.g += data[i + 1];
      entry.b += data[i + 2];
    } else {
      buckets.set(key, { count: 1, r: data[i], g: data[i + 1], b: data[i + 2] });
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, count)
    .map((b) => {
      const hex = (n: number) =>
        Math.min(255, Math.round(n / b.count))
          .toString(16)
          .padStart(2, '0');
      return `#${hex(b.r)}${hex(b.g)}${hex(b.b)}`;
    });
}

export async function renderQuickTransform(
  file: File,
  options: QuickTransformOptions
): Promise<File> {
  const img = await decodeFileToImage(file);
  const rotNorm = ((options.rotation % 360) + 360) % 360;
  const rotSwap = rotNorm === 90 || rotNorm === 270;
  const baseW = rotSwap ? img.height : img.width;
  const baseH = rotSwap ? img.width : img.height;

  const oriented = document.createElement('canvas');
  oriented.width = baseW;
  oriented.height = baseH;
  const oCtx = oriented.getContext('2d')!;
  oCtx.save();
  oCtx.translate(baseW / 2, baseH / 2);
  oCtx.rotate((rotNorm * Math.PI) / 180);
  oCtx.scale(options.flipH ? -1 : 1, options.flipV ? -1 : 1);
  oCtx.drawImage(img, -img.width / 2, -img.height / 2);
  oCtx.restore();

  const ratioObj = QUICK_CROP_RATIOS.find((r) => r.id === options.cropRatio);
  const crop = computeCroppedDimensions(baseW, baseH, ratioObj?.ratio ?? null);

  const out = document.createElement('canvas');
  out.width = crop.outWidth;
  out.height = crop.outHeight;
  const ctx = out.getContext('2d')!;

  if (options.cornerRadiusPct > 0) {
    const r = (Math.min(crop.outWidth, crop.outHeight) / 2) * (options.cornerRadiusPct / 50);
    ctx.beginPath();
    ctx.roundRect(0, 0, crop.outWidth, crop.outHeight, r);
    ctx.clip();
  }

  ctx.drawImage(
    oriented,
    crop.sx,
    crop.sy,
    crop.sw,
    crop.sh,
    0,
    0,
    crop.outWidth,
    crop.outHeight
  );

  const wm = options.watermarkText.trim();
  if (wm) {
    ctx.save();
    ctx.globalAlpha = options.watermarkOpacity;
    const fontSize = Math.max(16, Math.round(Math.min(crop.outWidth, crop.outHeight) / 20));
    ctx.font = `600 ${fontSize}px Inter, "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = Math.max(2, fontSize / 12);
    ctx.translate(crop.outWidth / 2, crop.outHeight / 2);
    ctx.rotate(-Math.PI / 6);
    const stepX = Math.max(180, ctx.measureText(wm).width + 90);
    const stepY = Math.max(120, fontSize * 4);
    const span = Math.max(crop.outWidth, crop.outHeight) * 1.4;
    for (let y = -span; y <= span; y += stepY) {
      for (let x = -span; x <= span; x += stepX) {
        ctx.strokeText(wm, x, y);
        ctx.fillText(wm, x, y);
      }
    }
    ctx.restore();
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('导出图片失败'))), 'image/png');
  });
  return new File([blob], `edited-${Date.now()}.png`, { type: 'image/png' });
}

export async function renderCollageImage(
  files: File[],
  options: { layout: QuickCollageLayout; gap: number; bg: string }
): Promise<File> {
  const imgs = await Promise.all(files.map((f) => decodeFileToImage(f)));
  if (imgs.length === 0) throw new Error('请先选择至少一张图片');

  const cellSize = 640;
  const gap = Math.max(0, options.gap);
  let w = cellSize;
  let h = cellSize;

  if (options.layout === 'horizontal') {
    w =
      imgs.reduce((acc, img) => acc + Math.round((img.width / img.height) * cellSize), 0) +
      gap * Math.max(0, imgs.length - 1);
    h = cellSize;
  } else if (options.layout === 'vertical') {
    w = cellSize;
    h =
      imgs.reduce((acc, img) => acc + Math.round((img.height / img.width) * cellSize), 0) +
      gap * Math.max(0, imgs.length - 1);
  } else {
    const cols = options.layout === 'grid2' ? 2 : 3;
    const rows = Math.ceil(imgs.length / cols);
    w = cols * cellSize + gap * Math.max(0, cols - 1);
    h = rows * cellSize + gap * Math.max(0, rows - 1);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const ctx = canvas.getContext('2d')!;
  if (options.bg !== 'transparent') {
    ctx.fillStyle = options.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (options.layout === 'horizontal') {
    let x = 0;
    for (const img of imgs) {
      const iw = Math.round((img.width / img.height) * cellSize);
      ctx.drawImage(img, x, 0, iw, cellSize);
      x += iw + gap;
    }
  } else if (options.layout === 'vertical') {
    let y = 0;
    for (const img of imgs) {
      const ih = Math.round((img.height / img.width) * cellSize);
      ctx.drawImage(img, 0, y, cellSize, ih);
      y += ih + gap;
    }
  } else {
    const cols = options.layout === 'grid2' ? 2 : 3;
    imgs.forEach((img, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = col * (cellSize + gap);
      const cy = row * (cellSize + gap);
      const aspect = img.width / img.height;
      let sx = 0;
      let sy = 0;
      let sw = img.width;
      let sh = img.height;
      if (aspect > 1) {
        sw = img.height;
        sx = (img.width - sw) / 2;
      } else {
        sh = img.width;
        sy = (img.height - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, cx, cy, cellSize, cellSize);
    });
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('生成拼图失败'))), 'image/png');
  });
  return new File([blob], `collage-${Date.now()}.png`, { type: 'image/png' });
}

async function buildIcoFromPngs(entries: Array<{ size: number; data: Uint8Array }>): Promise<Blob> {
  const headerSize = 6 + entries.length * 16;
  const totalBytes = headerSize + entries.reduce((sum, e) => sum + e.data.byteLength, 0);
  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, entries.length, true);
  let offset = headerSize;
  entries.forEach((entry, idx) => {
    const dir = 6 + idx * 16;
    out[dir] = entry.size >= 256 ? 0 : entry.size;
    out[dir + 1] = entry.size >= 256 ? 0 : entry.size;
    out[dir + 2] = 0;
    out[dir + 3] = 0;
    view.setUint16(dir + 4, 1, true);
    view.setUint16(dir + 6, 32, true);
    view.setUint32(dir + 8, entry.data.byteLength, true);
    view.setUint32(dir + 12, offset, true);
    out.set(entry.data, offset);
    offset += entry.data.byteLength;
  });
  return new Blob([buf], { type: 'image/x-icon' });
}

export function clampNormalizedCropRect(rect: NormalizedCropRect): NormalizedCropRect {
  const minSpan = 0.05;
  const x = Math.min(1 - minSpan, Math.max(0, Number.isFinite(rect.x) ? rect.x : 0));
  const y = Math.min(1 - minSpan, Math.max(0, Number.isFinite(rect.y) ? rect.y : 0));
  const width = Math.min(1 - x, Math.max(minSpan, Number.isFinite(rect.width) ? rect.width : 1));
  const height = Math.min(1 - y, Math.max(minSpan, Number.isFinite(rect.height) ? rect.height : 1));
  return { x, y, width, height };
}

export async function cropImageFileNormalized(
  file: File,
  rect: NormalizedCropRect
): Promise<File> {
  const img = await decodeFileToImage(file);
  const clamped = clampNormalizedCropRect(rect);
  const sx = Math.round(clamped.x * img.width);
  const sy = Math.round(clamped.y * img.height);
  const sw = Math.max(1, Math.round(clamped.width * img.width));
  const sh = Math.max(1, Math.round(clamped.height * img.height));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建裁切画布');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('裁切导出失败'))), 'image/png');
  });
  const base = file.name.replace(/\.[^.]+$/, '') || 'cropped';
  return new File([blob], `${base}-crop.png`, { type: 'image/png' });
}

export async function exportIconBundleZip(file: File, radiusPct: number): Promise<Blob> {
  const iconImg = await decodeFileToImage(file);
  const sizes = [16, 32, 48, 180, 192, 512];
  const zip = new JSZip();
  const icoEntries: Array<{ size: number; data: Uint8Array }> = [];

  for (const sz of sizes) {
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext('2d')!;
    const r = (sz / 2) * (radiusPct / 50);
    if (r > 0) {
      ctx.beginPath();
      ctx.roundRect(0, 0, sz, sz, r);
      ctx.clip();
    }
    const aspect = iconImg.width / iconImg.height;
    let sx = 0;
    let sy = 0;
    let sw = iconImg.width;
    let sh = iconImg.height;
    if (aspect > 1) {
      sw = iconImg.height;
      sx = (iconImg.width - sw) / 2;
    } else {
      sh = iconImg.width;
      sy = (iconImg.height - sh) / 2;
    }
    ctx.drawImage(iconImg, sx, sy, sw, sh, 0, 0, sz, sz);
    const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    zip.file(`icon-${sz}x${sz}.png`, bytes);
    if (sz <= 48) icoEntries.push({ size: sz, data: bytes });
  }

  zip.file('favicon.ico', await buildIcoFromPngs(icoEntries));
  return zip.generateAsync({ type: 'blob' });
}
