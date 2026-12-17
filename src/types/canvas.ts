import type { CanvasUiTheme } from '../utils/canvasTheme';

export type CanvasSourceTag =
  | '上传'
  | 'AI 生图'
  | 'AI 图生图'
  | 'AI 抠图'
  | 'PS 精修'
  | 'PhotoCraft'
  | 'FigCraft'
  | '高清修复'
  | '3D 样机'
  | '压缩转换'
  | '快捷精修'
  | '多图拼接'
  | '画板导出'
  | '裁切'
  | '示例';

export type CanvasActionKind =
  | 'matting'
  | 'ps'
  | 'restore'
  | 'mockup'
  | 'compress'
  | 'quick'
  | 'crop'
  | 'ai-img2img'
  | 'duplicate'
  | 'download'
  | 'toggle-lock'
  | 'delete';

export type ArtboardActionKind =
  | 'export-png'
  | 'flatten-to-canvas'
  | 'send-to-ps'
  | 'send-to-mockup'
  | 'duplicate'
  | 'toggle-lock'
  | 'delete';

export type CommonLayerActionKind =
  | 'duplicate'
  | 'toggle-lock'
  | 'delete'
  | 'bring-front'
  | 'send-back';

export type CanvasApplyMode = 'new' | 'replace';

export type CanvasInteractionMode =
  | 'select'
  | 'pan'
  | 'artboard'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'pen'
  | 'text';

export interface NormalizedCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasApplyPayload {
  file: File;
  mode: CanvasApplyMode;
  tag: CanvasSourceTag;
  title?: string;
  prompt?: string;
  model?: string;
}

export type InlineToolKind = 'matting' | 'restore' | 'compress' | 'quick' | 'ai-img2img';

export type BlendModeKind = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten';
export type ImageFitMode = 'contain' | 'cover' | 'fill';
export type StrokeStyleKind = 'solid' | 'dashed' | 'dotted';
export type StrokeAlignKind = 'inside' | 'center' | 'outside';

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
  isCropping?: boolean;
  // Figma UI3 Design Properties (all optional; transparent image by default)
  opacity?: number;
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
  cornerRadius?: number;
  blendMode?: BlendModeKind;
  fitMode?: ImageFitMode;
  fill?: string;
  fillVisible?: boolean;
  stroke?: string;
  strokeWidth?: number;
  strokeStyle?: StrokeStyleKind;
  strokeAlign?: StrokeAlignKind;
  strokeVisible?: boolean;
  shadowEnabled?: boolean;
  shadowX?: number;
  shadowY?: number;
  shadowBlur?: number;
  shadowColor?: string;
  shadowOpacity?: number;
  blur?: number;
  onAction?: (nodeId: string, action: CanvasActionKind) => void;
  onCropConfirm?: (nodeId: string, rect: NormalizedCropRect) => void;
  onCropCancel?: () => void;
}

export interface CanvasArtboardNodeData extends Record<string, unknown> {
  title: string;
  backgroundColor: string;
  cornerRadius: number;
  opacity?: number;
  stroke?: string;
  strokeWidth?: number;
  shadowEnabled?: boolean;
  locked?: boolean;
  uiTheme?: CanvasUiTheme;
  onChange?: (nodeId: string, patch: Partial<CanvasArtboardNodeData>) => void;
  onAction?: (nodeId: string, action: ArtboardActionKind) => void;
}

export type VectorShapeKind = 'rect' | 'ellipse' | 'arrow' | 'line' | 'freehand';

export interface CanvasVectorNodeData extends Record<string, unknown> {
  title: string;
  shape: VectorShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius?: number;
  opacity: number;
  points?: Array<{ x: number; y: number }>;
  arrowEnd?: boolean;
  locked?: boolean;
  uiTheme?: CanvasUiTheme;
  onChange?: (nodeId: string, patch: Partial<CanvasVectorNodeData>) => void;
  onAction?: (nodeId: string, action: CommonLayerActionKind) => void;
}

export interface CanvasTextNodeData extends Record<string, unknown> {
  title: string;
  text: string;
  fontSize: number;
  fontFamily?: string;
  lineHeight?: number;
  letterSpacing?: number;
  fontWeight: 'normal' | 'bold';
  color: string;
  backgroundColor: string;
  align: 'left' | 'center' | 'right';
  locked?: boolean;
  uiTheme?: CanvasUiTheme;
  onChange?: (nodeId: string, patch: Partial<CanvasTextNodeData>) => void;
  onAction?: (nodeId: string, action: CommonLayerActionKind) => void;
}
