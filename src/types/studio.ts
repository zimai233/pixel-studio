export type StudioTab = 'matting' | 'compress' | 'convert' | 'toolkit';

export type MattingModelId =
  | 'rmbg-1.4'
  | 'birefnet-lite'
  | 'modnet'
  | 'anime-seg';

export type SamBooleanMode = 'replace' | 'union' | 'subtract';

export type BrushMode = 'none' | 'keep' | 'erase' | 'sam-point' | 'sam-box';

export interface SamPoint {
  x: number; // normalized [0, 1]
  y: number; // normalized [0, 1]
  label: 1 | 0; // 1 = foreground (+), 0 = background (-)
}

export interface SamBox {
  x1: number; // normalized [0, 1]
  y1: number;
  x2: number;
  y2: number;
}

export interface RefinementSettings {
  guidedFilterRadius: number; // 0 = off, 1..12
  morphRadius: number; // -10..+10 (negative = erode, positive = dilate)
  featherRadius: number; // 0..15
  decontaminate: number; // 0..100 (%)
  stickerOutlineWidth: number; // 0..30 px
  stickerOutlineColor: string;
}

export interface ModelProgress {
  status: 'idle' | 'loading' | 'ready' | 'running' | 'error';
  message: string;
  progress?: number; // 0..100
  backend?: 'webgpu' | 'wasm';
}

export type CompressFormat = 'jpeg' | 'webp' | 'png' | 'avif';

export interface CompressTaskItem {
  id: string;
  file: File;
  originalUrl: string;
  originalSize: number;
  width: number;
  height: number;
  compressedBlob?: Blob;
  compressedUrl?: string;
  compressedSize?: number;
  status: 'pending' | 'processing' | 'done' | 'error';
  error?: string;
}
