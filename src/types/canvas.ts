import type { CanvasUiTheme } from '../utils/canvasTheme';

export type CanvasSourceTag =
  | '上传'
  | 'AI 生图'
  | 'AI 图生图'
  | 'AI 抠图'
  | 'PS 精修'
  | '高清修复'
  | '3D 样机'
  | '压缩转换'
  | '快捷精修'
  | '多图拼接'
  | '示例';

export type CanvasActionKind =
  | 'matting'
  | 'ps'
  | 'restore'
  | 'mockup'
  | 'compress'
  | 'quick'
  | 'ai-img2img'
  | 'duplicate'
  | 'download'
  | 'toggle-lock'
  | 'delete';

export type CanvasApplyMode = 'new' | 'replace';

export type CanvasInteractionMode = 'select' | 'pan';

export interface CanvasApplyPayload {
  file: File;
  mode: CanvasApplyMode;
  tag: CanvasSourceTag;
  title?: string;
  prompt?: string;
  model?: string;
}

export type InlineToolKind = 'matting' | 'restore' | 'compress' | 'quick' | 'ai-img2img';

export interface CanvasImageNodeData extends Record<string, unknown> {
  title: string;
  file: File;
  url: string;
  naturalWidth: number;
  naturalHeight: number;
  sourceTag: CanvasSourceTag;
  prompt?: string;
  model?: string;
  locked?: boolean;
  createdAt: number;
  uiTheme?: CanvasUiTheme;
  activeInlineTool?: InlineToolKind | null;
  onAction?: (nodeId: string, action: CanvasActionKind) => void;
}
