export type PsEditorTheme = 'light' | 'dark';
export type PsEditorLoadMode = 'replace' | 'layer';

export interface PsEditorIncoming {
  file: File;
  mode: PsEditorLoadMode;
  token: number;
}

export interface PsEditorInfo {
  width: number;
  height: number;
  layerCount: number;
  transparent: boolean;
  theme: string;
  lang: string;
}

export interface PsEditorBridgeApi {
  command: (key:string)=>string|undefined;
  isReady: () => boolean;
  getInfo: () => PsEditorInfo;
  setTheme: (theme: PsEditorTheme) => void;
  newCanvas: (width: number, height: number, transparent?: boolean) => Promise<void>;
  openNewDialog: () => void;
  triggerSaveDialog: () => void;
  loadImageFile: (file: File, mode: PsEditorLoadMode) => Promise<{ width: number; height: number }>;
  exportPngBlob: () => Promise<Blob>;
}

export const PS_EDITOR_BRIDGE_KEY = '__PIXEL_STUDIO_PS_BRIDGE__';

/**
 * Builds the relative URL for the vendored miniPaint PS editor iframe.
 * Defaults to Simplified Chinese (`zh`) and keeps relative paths for GitHub Pages (`base: './'`).
 */
export function buildPsEditorUrl(
  baseUrl = './ps-editor/index.html',
  options: { lang?: string; theme?: PsEditorTheme } = {}
): string {
  const lang = options.lang || 'zh';
  const theme = options.theme || 'light';
  const sep = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${sep}lang=${encodeURIComponent(lang)}&theme=${encodeURIComponent(theme)}`;
}

/**
 * Extracts the bridge API from a same-origin PS editor iframe when ready.
 */
export function getPsEditorBridge(iframe: HTMLIFrameElement | null): PsEditorBridgeApi | null {
  if (!iframe) return null;
  try {
    const win = iframe.contentWindow as (Window & { [PS_EDITOR_BRIDGE_KEY]?: PsEditorBridgeApi }) | null;
    const bridge = win?.[PS_EDITOR_BRIDGE_KEY];
    if (!bridge || typeof bridge.isReady !== 'function' || !bridge.isReady()) {
      return null;
    }
    return bridge;
  } catch {
    return null;
  }
}

export function buildExportFileName(prefix = 'ps-edited', ext = 'png'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'ps-edited';
  const safeExt = ext.replace(/[^a-zA-Z0-9]/g, '') || 'png';
  return `${safePrefix}-${Date.now()}.${safeExt}`;
}

function isValidInfo(info: unknown): info is PsEditorInfo {
  if (!info || typeof info !== 'object') return false;
  const candidate = info as Partial<PsEditorInfo>;
  return (
    typeof candidate.width === 'number' &&
    typeof candidate.height === 'number' &&
    typeof candidate.layerCount === 'number' &&
    typeof candidate.transparent === 'boolean'
  );
}

export function isPsEditorReadyMessage(
  data: unknown
): data is { type: 'ps-editor:ready'; info: PsEditorInfo } {
  if (!data || typeof data !== 'object') return false;
  const msg = data as { type?: unknown; info?: unknown };
  return msg.type === 'ps-editor:ready' && isValidInfo(msg.info);
}

export function isPsEditorStateMessage(
  data: unknown
): data is { type: 'ps-editor:state'; info: PsEditorInfo } {
  if (!data || typeof data !== 'object') return false;
  const msg = data as { type?: unknown; info?: unknown };
  return msg.type === 'ps-editor:state' && isValidInfo(msg.info);
}
