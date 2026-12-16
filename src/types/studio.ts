export type StudioTab = 'matting' | 'mockup' | 'compress' | 'toolkit' | 'restore';

export type SamBooleanMode = 'replace' | 'union' | 'subtract';

export type StudioMode = 'auto' | 'sam' | 'brush';

export type BrushTool = 'keep' | 'erase';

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
  guidedFilterRadius: number;
  morphRadius: number;
  featherRadius: number;
  decontaminate: number;
  stickerOutlineWidth: number;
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
  sourceWidth?: number;
  sourceHeight?: number;
  compressedBlob?: Blob;
  compressedUrl?: string;
  compressedSize?: number;
  status: 'pending' | 'processing' | 'done' | 'error';
  error?: string;
}
