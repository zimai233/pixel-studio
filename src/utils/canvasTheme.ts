export type CanvasUiTheme = 'light' | 'dark';

export const DEFAULT_CANVAS_BG: Record<CanvasUiTheme, string> = {
  light: '#f5f6fb',
  dark: '#131520',
};

export interface CanvasBgPreset {
  label: string;
  hex: string;
}

export const CANVAS_BG_PRESETS: CanvasBgPreset[] = [
  { label: '浅灰紫', hex: '#f5f6fb' },
  { label: '纯白', hex: '#ffffff' },
  { label: '暖纸', hex: '#f6f2eb' },
  { label: '冷雾蓝', hex: '#eef3fa' },
  { label: '柔雾绿', hex: '#eef5f1' },
  { label: '深夜蓝', hex: '#131520' },
  { label: '暗炭灰', hex: '#1f2128' },
  { label: '纯黑', hex: '#0d0e12' },
];

const THEME_STORAGE_KEY = 'pixel_studio_canvas_theme_v1';
const BG_STORAGE_KEY = 'pixel_studio_canvas_bg_v1';

export function isValidHexColor(hex: string): boolean {
  return /^#([0-9a-fA-F]{6})$/.test(hex.trim());
}

export function normalizeHexColor(hex: string): string | null {
  const trimmed = hex.trim();
  const short = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^#([0-9a-fA-F]{6})$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return null;
}

export function getRelativeLuminance(hex: string): number {
  const norm = normalizeHexColor(hex) ?? '#f5f6fb';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function computeDotColorForBg(hex: string): string {
  const lum = getRelativeLuminance(hex);
  return lum >= 0.45 ? '#c8cce2' : '#2e334a';
}

export function loadCanvasTheme(): CanvasUiTheme {
  if (typeof window === 'undefined' || !window.localStorage) return 'light';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveCanvasTheme(theme: CanvasUiTheme): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

export function loadCustomCanvasBg(): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(BG_STORAGE_KEY);
    return raw && isValidHexColor(raw) ? raw.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function saveCustomCanvasBg(hex: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!hex) {
      window.localStorage.removeItem(BG_STORAGE_KEY);
    } else {
      const norm = normalizeHexColor(hex);
      if (norm) window.localStorage.setItem(BG_STORAGE_KEY, norm);
    }
  } catch {
    // ignore storage errors
  }
}
