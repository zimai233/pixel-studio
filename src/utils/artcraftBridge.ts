export type ArtCraftAppKind = 'photocraft' | 'figcraft';

export interface ArtCraftReadyMessage {
  type: 'artcraft:ready';
  app: ArtCraftAppKind;
}

export interface ArtCraftFileMessage {
  type: 'artcraft:exported' | 'artcraft:selection-captured' | 'artcraft:snapshot';
  app: ArtCraftAppKind;
  target?: 'ps' | 'mockup' | 'matting' | 'restore';
  filename: string;
  mimeType: string;
  file: File;
}

export interface ArtCraftFileLoadedMessage {
  type: 'artcraft:file-loaded';
  app: ArtCraftAppKind;
  filename: string;
}

export interface ArtCraftErrorMessage {
  type: 'artcraft:error';
  app: ArtCraftAppKind;
  message: string;
}

export type ArtCraftBridgeMessage =
  | ArtCraftReadyMessage
  | ArtCraftFileMessage
  | ArtCraftFileLoadedMessage
  | ArtCraftErrorMessage;

const VALID_TYPES = new Set([
  'artcraft:ready',
  'artcraft:exported',
  'artcraft:selection-captured',
  'artcraft:snapshot',
  'artcraft:file-loaded',
  'artcraft:error',
]);

export function isArtCraftMessage(
  data: unknown,
  expectedApp?: ArtCraftAppKind
): data is ArtCraftBridgeMessage {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (typeof d.type !== 'string' || !VALID_TYPES.has(d.type)) return false;
  if (d.app !== 'photocraft' && d.app !== 'figcraft') return false;
  if (expectedApp && d.app !== expectedApp) return false;
  return true;
}

export function sendFileToArtCraft(
  iframe: HTMLIFrameElement | null,
  file: File
): boolean {
  const win = iframe?.contentWindow;
  if (!win) return false;
  win.postMessage(
    {
      type: 'artcraft:load-file',
      filename: file.name,
      file,
    },
    '*'
  );
  return true;
}

export function setArtCraftTheme(
  iframe: HTMLIFrameElement | null,
  theme: 'light' | 'dark'
): boolean {
  const win = iframe?.contentWindow;
  if (!win) return false;
  win.postMessage(
    {
      type: 'artcraft:set-theme',
      theme,
    },
    '*'
  );
  return true;
}

export function exportSelectionFromArtCraft(
  iframe: HTMLIFrameElement | null,
  target: 'ps' | 'mockup' | 'matting' | 'restore' = 'ps'
): boolean {
  const win = iframe?.contentWindow;
  if (!win) return false;
  win.postMessage(
    {
      type: 'artcraft:export-selection',
      target,
    },
    '*'
  );
  return true;
}

/**
 * Rasterizes an SVG File (e.g. copied from FigCraft) into a crisp 2x PNG File
 * so raster tools (PhotoCraft, AI Matting, Restore, 3D Mockup) can process it directly.
 */
export async function ensureRasterImageFile(file: File, scale = 2): Promise<File> {
  const isSvg =
    file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  if (!isSvg) return file;

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('SVG 渲染失败'));
      el.src = url;
    });
    const baseW = Math.max(64, img.naturalWidth || img.width || 512);
    const baseH = Math.max(64, img.naturalHeight || img.height || 512);
    const w = Math.min(4096, Math.round(baseW * scale));
    const h = Math.min(4096, Math.round(baseH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 编码失败'))), 'image/png')
    );
    const pngName = file.name.replace(/\.svg$/i, '') + '.png';
    return new File([blob], pngName, { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
