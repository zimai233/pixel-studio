import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUp,
  ArrowUpToLine,
  Bold,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FlipHorizontal,
  FlipVertical,
  Frame,
  Grid2x2,
  Group,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  LayoutGrid,
  Link2,
  Link2Off,
  Lock,
  Maximize2,
  Minus,
  Paintbrush,
  PanelRightClose,
  PenTool,
  Plus,
  RotateCcw,
  RotateCw,
  Shapes,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AiGenerationMode,
  AiImageGenerateResult,
  AiImageProviderConfig,
} from '../services/aiImageGenerator';
import type {
  ArtboardActionKind,
  BlendModeKind,
  CanvasActionKind,
  CanvasApplyPayload,
  CanvasArtboardNodeData,
  CanvasImageNodeData,
  CanvasInteractionMode,
  CanvasTextNodeData,
  CanvasVectorNodeData,
  ImageFitMode,
  StrokeAlignKind,
  StrokeStyleKind,
} from '../types/canvas';
import type { LayerOrderMove } from '../utils/canvasLayers';
import type { AlignDirection } from '../utils/canvasLayout';
import {
  CANVAS_BG_PRESETS,
  normalizeHexColor,
  type CanvasUiTheme,
} from '../utils/canvasTheme';
import {
  CanvasInlineToolPanel,
  type InlinePanelState,
  type InlineTargetNode,
} from './CanvasInlineToolPanel';

export interface InspectableNode {
  id: string;
  type?: string;
  position: { x: number; y: number };
  width?: number;
  height?: number;
  style?: { width?: number | string; height?: number | string };
  selected?: boolean;
  zIndex?: number;
  data: Record<string, unknown>;
}

export interface CanvasPropertiesPanelProps {
  selectedNodes: InspectableNode[];
  uiTheme: CanvasUiTheme;
  effectiveCanvasBg: string;
  customCanvasBg: string | null;
  zoomPct: number;
  aiConfig: AiImageProviderConfig;
  inlinePanel: InlinePanelState | null;
  interactionMode?: CanvasInteractionMode;
  penStrokeColor?: string;
  penStrokeWidth?: number;
  penOpacity?: number;
  onSetPenStrokeColor?: (hex: string) => void;
  onSetPenStrokeWidth?: (width: number) => void;
  onSetPenOpacity?: (opacity: number) => void;
  onOpenMockup: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomTo: (zoom: number) => void;
  onFitView: () => void;
  onFitSelection: () => void;
  onSetCustomBg: (hex: string | null) => void;
  onArrangeGrid: (onlySelected?: boolean) => void;
  onUpdateGeometry: (
    nodeId: string,
    patch: { x?: number; y?: number; width?: number; height?: number }
  ) => void;
  onPatchNodeData: (nodeId: string, patch: Record<string, unknown>) => void;
  onReorderLayer: (nodeId: string, move: LayerOrderMove) => void;
  onToggleLock: (nodeId: string) => void;
  onDuplicate: (nodeId: string) => void;
  onDelete: (ids: string[]) => void;
  onAlignSelected: (direction: AlignDirection) => void;
  onArtboardAction: (nodeId: string, action: ArtboardActionKind) => void;
  onImageAction: (nodeId: string, action: CanvasActionKind) => void;
  onExportStyledImage: (
    nodeId: string,
    options: { scale: 1 | 2 | 3; format: 'png' | 'jpeg' | 'webp' }
  ) => void;
  onOpenPsBatch: (files: File[]) => void;
  onOpenCollage: (targets: InlineTargetNode[]) => void;
  onOpenCompressBatch: (targets: InlineTargetNode[]) => void;
  onSaveAiConfig: (next: AiImageProviderConfig) => void;
  onSwitchInlinePanel: (next: InlinePanelState | null) => void;
  onApplyToCanvas: (sourceNodeId: string | null, payload: CanvasApplyPayload) => void;
  onAiGenerated: (
    result: AiImageGenerateResult,
    meta: { mode: AiGenerationMode; prompt: string },
    sourceNodeId: string | null
  ) => void;
  onCollapse: () => void;
}

const SWATCHES = ['#0d99ff', '#14ae5c', '#ffcd29', '#f24822', '#ffffff', '#1e1e1e'];
const ARTBOARD_SWATCHES = ['#ffffff', '#f5f5f5', '#e5f4ff', '#1e1e1e', 'transparent'];

const BLEND_MODES: Array<{ id: BlendModeKind; label: string }> = [
  { id: 'normal', label: '正常 (Normal)' },
  { id: 'multiply', label: '正片叠底 (Multiply)' },
  { id: 'screen', label: '滤色 (Screen)' },
  { id: 'overlay', label: '叠加 (Overlay)' },
  { id: 'darken', label: '变暗 (Darken)' },
  { id: 'lighten', label: '变亮 (Lighten)' },
];

export const CanvasPropertiesPanel: React.FC<CanvasPropertiesPanelProps> = ({
  selectedNodes,
  uiTheme,
  effectiveCanvasBg,
  customCanvasBg,
  zoomPct,
  aiConfig,
  inlinePanel,
  interactionMode,
  penStrokeColor = '#0d99ff',
  penStrokeWidth = 4,
  penOpacity = 1,
  onSetPenStrokeColor,
  onSetPenStrokeWidth,
  onSetPenOpacity,
  onOpenMockup,
  onZoomIn,
  onZoomOut,
  onZoomTo,
  onFitView,
  onFitSelection,
  onSetCustomBg,
  onArrangeGrid,
  onUpdateGeometry,
  onPatchNodeData,
  onReorderLayer,
  onToggleLock,
  onDuplicate,
  onDelete,
  onAlignSelected,
  onArtboardAction,
  onImageAction,
  onExportStyledImage,
  onOpenPsBatch,
  onOpenCollage,
  onOpenCompressBatch,
  onSaveAiConfig,
  onSwitchInlinePanel,
  onApplyToCanvas,
  onAiGenerated,
  onCollapse,
}) => {
  const isDark = uiTheme === 'dark';
  const [hexDraft, setHexDraft] = useState(effectiveCanvasBg);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [lockAspect, setLockAspect] = useState(true);
  const [exportScale, setExportScale] = useState<1 | 2 | 3>(2);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpeg' | 'webp'>('png');
  const zoomMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHexDraft(effectiveCanvasBg);
  }, [effectiveCanvasBg]);

  useEffect(() => {
    if (!zoomMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (zoomMenuRef.current && !zoomMenuRef.current.contains(e.target as Node)) {
        setZoomMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [zoomMenuOpen]);

  const cardCls = isDark
    ? 'bg-[#2c2c2c]/98 border-[#3e3e3e] text-[#f5f5f5] shadow-[0_6px_24px_rgba(0,0,0,0.48),0_0_0_0.5px_rgba(255,255,255,0.08)] canvas-dark'
    : 'bg-[#ffffff]/98 border-[#e6e6e6] text-[#1e1e1e] shadow-[0_2px_12px_rgba(0,0,0,0.08),0_0_0_0.5px_rgba(0,0,0,0.06)]';
  const dividerCls = isDark ? 'border-[#3c3c3c]' : 'border-[#ebebeb]';
  const mutedCls = isDark ? 'text-[#a3a3a3]' : 'text-[#6e6e6e]';
  const inputCls = isDark
    ? 'bg-[#383838] border-[#4a4a4a] text-[#f5f5f5]'
    : 'bg-[#f5f5f5] border-[#e6e6e6] text-[#1e1e1e]';
  const activeSoftBtnCls = isDark
    ? 'bg-[#1f3952] border-[#0d99ff] text-[#7cc4fa] font-semibold'
    : 'bg-[#e5f4ff] border-[#0d99ff] text-[#007be5] font-semibold';
  const menuCls = isDark
    ? 'bg-[#2c2c2c] border-[#3e3e3e] text-[#f5f5f5] shadow-[0_12px_36px_rgba(0,0,0,0.55)]'
    : 'bg-[#ffffff] border-[#e6e6e6] text-[#1e1e1e] shadow-[0_8px_28px_rgba(0,0,0,0.14)]';
  const rowHoverCls = isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]';

  const single = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const singleW = single ? Math.round(Number(single.style?.width ?? single.width ?? 200) || 200) : 0;
  const singleH = single ? Math.round(Number(single.style?.height ?? single.height ?? 150) || 150) : 0;
  const singleX = single ? Math.round(single.position.x) : 0;
  const singleY = single ? Math.round(single.position.y) : 0;

  const selectedImages = selectedNodes.filter((n) => n.type === 'imageNode');

  const toInlineTarget = (n: InspectableNode): InlineTargetNode => {
    const d = n.data as CanvasImageNodeData;
    return {
      id: n.id,
      title: d.title,
      file: d.file,
      url: d.url,
      naturalWidth: d.naturalWidth,
      naturalHeight: d.naturalHeight,
    };
  };

  const renderNumberField = (
    label: string,
    value: number,
    onCommit: (val: number) => void,
    min?: number,
    max?: number
  ) => (
    <label className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] ${inputCls}`}>
      <span className={`font-mono text-[10px] shrink-0 ${mutedCls}`}>{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (!Number.isFinite(parsed)) return;
          let next = Math.round(parsed);
          if (min !== undefined) next = Math.max(min, next);
          if (max !== undefined) next = Math.min(max, next);
          onCommit(next);
        }}
        className="w-full bg-transparent outline-none font-mono text-[11px] tabular-nums"
      />
    </label>
  );

  const renderLayerOrderRow = (nodeId: string, locked: boolean) => (
    <div className={`space-y-2 pt-3 border-t ${dividerCls}`}>
      <span className={`block text-[10px] font-semibold uppercase tracking-wide ${mutedCls}`}>
        图层顺序与操作
      </span>
      <div className="grid grid-cols-4 gap-1">
        <button type="button" onClick={() => onReorderLayer(nodeId, 'top')} className="studio-option py-1 flex items-center justify-center gap-0.5 text-[10px]" title="置于顶层 (Ctrl+])">
          <ArrowUpToLine className="w-3 h-3" />置顶
        </button>
        <button type="button" onClick={() => onReorderLayer(nodeId, 'up')} className="studio-option py-1 flex items-center justify-center gap-0.5 text-[10px]" title="上移一层 (])">
          <ArrowUp className="w-3 h-3" />上移
        </button>
        <button type="button" onClick={() => onReorderLayer(nodeId, 'down')} className="studio-option py-1 flex items-center justify-center gap-0.5 text-[10px]" title="下移一层 ([)">
          <ArrowDown className="w-3 h-3" />下移
        </button>
        <button type="button" onClick={() => onReorderLayer(nodeId, 'bottom')} className="studio-option py-1 flex items-center justify-center gap-0.5 text-[10px]" title="置于底层 (Ctrl+[)">
          <ArrowDownToLine className="w-3 h-3" />置底
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <button type="button" onClick={() => onDuplicate(nodeId)} className="studio-option py-1.5 flex items-center justify-center gap-1 text-[11px]">
          <Copy className="w-3 h-3" />复制
        </button>
        <button type="button" onClick={() => onToggleLock(nodeId)} className="studio-option py-1.5 flex items-center justify-center gap-1 text-[11px]">
          {locked ? <Lock className="w-3 h-3 text-amber-500" /> : <Unlock className="w-3 h-3" />}
          {locked ? '解锁' : '锁定'}
        </button>
        <button type="button" onClick={() => onDelete([nodeId])} className="studio-option py-1.5 flex items-center justify-center gap-1 text-[11px] text-rose-500">
          <Trash2 className="w-3 h-3" />删除
        </button>
      </div>
    </div>
  );

  return (
    <aside
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={`nodrag nopan w-[280px] h-full flex flex-col backdrop-blur-md border rounded-2xl overflow-hidden text-xs ${cardCls}`}
    >
      {/* Top Right Utility Header (Figma-clean: 3D Mockup CTA + Zoom Dropdown + Collapse) */}
      <div className={`px-2.5 py-2 border-b flex items-center justify-between gap-1.5 shrink-0 ${dividerCls}`}>
        <button
          type="button"
          onClick={onOpenMockup}
          title="打开 3D 样机工作室（选中单张图片时自动载入）"
          className="px-2.5 py-1.5 rounded-lg bg-[#0d99ff] hover:bg-[#007be5] text-white text-[11px] font-semibold flex items-center gap-1 shadow-sm shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5" />
          3D 样机
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <div ref={zoomMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setZoomMenuOpen((v) => !v)}
              title="画布缩放视图选项"
              className={`px-2 py-1 rounded-lg text-[11px] font-mono flex items-center gap-1 border ${
                isDark
                  ? 'border-[#3e3e3e] bg-[#383838] hover:bg-[#444444] text-[#f5f5f5]'
                  : 'border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#ebebeb] text-[#1e1e1e]'
              }`}
            >
              <span>{zoomPct}%</span>
              <ChevronDown className="w-3 h-3 opacity-75" />
            </button>

            {zoomMenuOpen && (
              <div
                className={`absolute right-0 top-full mt-1.5 z-50 w-48 rounded-xl border p-1 space-y-0.5 text-[11px] ${menuCls}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onZoomIn();
                    setZoomMenuOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between ${rowHoverCls}`}
                >
                  <span className="flex items-center gap-1.5"><ZoomIn className="w-3.5 h-3.5" />放大</span>
                  <span className={`font-mono text-[10px] ${mutedCls}`}>Ctrl+=</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onZoomOut();
                    setZoomMenuOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between ${rowHoverCls}`}
                >
                  <span className="flex items-center gap-1.5"><ZoomOut className="w-3.5 h-3.5" />缩小</span>
                  <span className={`font-mono text-[10px] ${mutedCls}`}>Ctrl+-</span>
                </button>
                <div className={`my-1 border-t ${dividerCls}`} />
                <button
                  type="button"
                  onClick={() => {
                    onFitView();
                    setZoomMenuOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between ${rowHoverCls}`}
                >
                  <span className="flex items-center gap-1.5"><Maximize2 className="w-3.5 h-3.5" />适应画布</span>
                  <span className={`font-mono text-[10px] ${mutedCls}`}>⇧1</span>
                </button>
                <button
                  type="button"
                  disabled={selectedNodes.length === 0}
                  onClick={() => {
                    onFitSelection();
                    setZoomMenuOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between disabled:opacity-40 ${rowHoverCls}`}
                >
                  <span>聚焦选中元素</span>
                  <span className={`font-mono text-[10px] ${mutedCls}`}>⇧2</span>
                </button>
                <div className={`my-1 border-t ${dividerCls}`} />
                {[
                  { label: '50%', val: 0.5, shortcut: '' },
                  { label: '100% 实际大小', val: 1, shortcut: 'Ctrl+0' },
                  { label: '200%', val: 2, shortcut: '' },
                ].map((item) => (
                  <button
                    key={item.val}
                    type="button"
                    onClick={() => {
                      onZoomTo(item.val);
                      setZoomMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between ${rowHoverCls}`}
                  >
                    <span>{item.label}</span>
                    {item.shortcut && <span className={`font-mono text-[10px] ${mutedCls}`}>{item.shortcut}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onCollapse}
            title="收起右侧属性栏 (Ctrl+\)"
            className={`p-1.5 rounded-lg ${isDark ? 'hover:bg-[#383838] text-[#a3a3a3]' : 'hover:bg-[#f0f0f0] text-[#6e6e6e]'}`}
          >
            <PanelRightClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mode A: Embedded Inline Tool (Matting / Restore / Compress / Quick / Collage / AI) */}
      {inlinePanel ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className={`px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${dividerCls}`}>
            <button
              type="button"
              onClick={() => onSwitchInlinePanel(null)}
              className="text-[11px] font-medium text-[#0d99ff] flex items-center gap-1 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              返回属性面板
            </button>
            <span className={`text-[10px] ${mutedCls}`}>悬浮编辑</span>
          </div>
          <CanvasInlineToolPanel
            embedded
            panel={inlinePanel}
            uiTheme={uiTheme}
            aiConfig={aiConfig}
            onSaveAiConfig={onSaveAiConfig}
            onSwitchPanel={onSwitchInlinePanel}
            onApplyToCanvas={onApplyToCanvas}
            onAiGenerated={onAiGenerated}
          />
        </div>
      ) : (
        /* Mode B: Figma UI3 Context-Sensitive Design Inspector */
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
          {/* 1. No Selection -> Pen Properties (when active) + Page Background */}
          {selectedNodes.length === 0 && (
            <>
              {interactionMode === 'pen' && (
                <div className={`pb-3 border-b space-y-2.5 ${dividerCls}`}>
                  <span className="font-semibold text-xs flex items-center gap-1.5">
                    <PenTool className="w-3.5 h-3.5 text-[#0d99ff]" />
                    画笔属性 (Pen)
                  </span>

                  <div className="space-y-1.5">
                    <span className="block font-medium text-[11px]">描边颜色 (Stroke)</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SWATCHES.map((hex) => (
                        <button
                          key={`pen-${hex}`}
                          type="button"
                          onClick={() => onSetPenStrokeColor?.(hex)}
                          className={`w-5 h-5 rounded-md border border-black/20 ${
                            penStrokeColor.toLowerCase() === hex.toLowerCase()
                              ? 'ring-2 ring-[#0d99ff]'
                              : ''
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="自定义画笔颜色"
                        value={normalizeHexColor(penStrokeColor) ?? '#0d99ff'}
                        onChange={(e) => onSetPenStrokeColor?.(e.target.value)}
                        className="w-5 h-5 rounded border border-black/20 cursor-pointer p-0 bg-transparent"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>线条粗细</span>
                      <span className="font-mono">{penStrokeWidth} px</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={18}
                      value={penStrokeWidth}
                      onChange={(e) => onSetPenStrokeWidth?.(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>不透明度</span>
                      <span className="font-mono">{Math.round(penOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={penOpacity}
                      onChange={(e) => onSetPenOpacity?.(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs flex items-center gap-1.5">
                    <Paintbrush className="w-3.5 h-3.5 text-[#0d99ff]" />
                    页面 (Page)
                  </span>
                  {customCanvasBg && (
                    <button
                      type="button"
                      onClick={() => onSetCustomBg(null)}
                      className="text-[10px] text-[#0d99ff] flex items-center gap-0.5 hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" />
                      随主题默认
                    </button>
                  )}
                </div>

                <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                  画布背景色 (Background)
                </span>

                <div className="grid grid-cols-4 gap-1.5">
                  {CANVAS_BG_PRESETS.map((preset) => {
                    const active = effectiveCanvasBg.toLowerCase() === preset.hex;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => onSetCustomBg(preset.hex)}
                        title={`${preset.label} (${preset.hex})`}
                        className={`flex flex-col items-center gap-1 p-1 rounded-lg border text-[10px] transition ${
                          active
                            ? 'border-[#0d99ff] ring-1 ring-[#0d99ff]'
                            : isDark
                              ? 'border-[#3e3e3e] hover:border-[#0d99ff]'
                              : 'border-[#e6e6e6] hover:border-[#0d99ff]'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/15"
                          style={{ backgroundColor: preset.hex }}
                        />
                        <span className="truncate w-full text-center">{preset.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="自定义画布底色"
                    value={normalizeHexColor(effectiveCanvasBg) ?? '#f5f5f5'}
                    onChange={(e) => onSetCustomBg(e.target.value)}
                    className="w-8 h-8 rounded-lg border border-[#e6e6e6] cursor-pointer p-0 bg-transparent shrink-0"
                  />
                  <input
                    type="text"
                    value={hexDraft}
                    onChange={(e) => {
                      setHexDraft(e.target.value);
                      const norm = normalizeHexColor(e.target.value);
                      if (norm) onSetCustomBg(norm);
                    }}
                    placeholder="#f5f5f5"
                    className={`flex-1 px-2.5 py-1.5 rounded-lg border font-mono text-xs outline-none focus:border-[#0d99ff] ${inputCls}`}
                  />
                </div>
              </div>

              <div className={`pt-3 border-t space-y-1.5 ${dividerCls}`}>
                <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
                  点选画布中的图片、画板、矢量或文字，即可在此编辑位置、外观、填充、描边、效果与导出。主题与视图偏好已收纳至左上角设置菜单。
                </p>
              </div>
            </>
          )}

          {/* 2. Single Artboard Selected */}
          {single && single.type === 'artboardNode' && (() => {
            const ab = single.data as CanvasArtboardNodeData;
            const hasAbStroke = Boolean(ab.stroke && ab.stroke !== 'transparent' && (ab.strokeWidth ?? 0) > 0);
            return (
              <>
                <div className="space-y-2">
                  <span className="font-semibold text-xs flex items-center gap-1.5">
                    <Frame className="w-3.5 h-3.5 text-[#0d99ff]" />
                    画板属性 (Frame)
                  </span>
                  <input
                    type="text"
                    value={ab.title}
                    onChange={(e) => onPatchNodeData(single.id, { title: e.target.value })}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none focus:border-[#0d99ff] ${inputCls}`}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    {renderNumberField('X', singleX, (x) => onUpdateGeometry(single.id, { x }))}
                    {renderNumberField('Y', singleY, (y) => onUpdateGeometry(single.id, { y }))}
                    {renderNumberField('W', singleW, (width) => onUpdateGeometry(single.id, { width }), 120)}
                    {renderNumberField('H', singleH, (height) => onUpdateGeometry(single.id, { height }), 120)}
                  </div>
                </div>

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                    外观 (Appearance)
                  </span>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>不透明度</span>
                      <span className="font-mono">{Math.round((ab.opacity ?? 1) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={ab.opacity ?? 1}
                      onChange={(e) => onPatchNodeData(single.id, { opacity: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>圆角 (Radius)</span>
                      <span className="font-mono">{ab.cornerRadius ?? 0} px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={64}
                      value={ab.cornerRadius ?? 0}
                      onChange={(e) => onPatchNodeData(single.id, { cornerRadius: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                    填充 (Fill)
                  </span>
                  <div className="flex items-center gap-1.5">
                    {ARTBOARD_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onPatchNodeData(single.id, { backgroundColor: hex })}
                        className={`w-6 h-6 rounded-lg border ${
                          ab.backgroundColor === hex ? 'ring-2 ring-[#0d99ff]' : 'border-black/20'
                        }`}
                        style={{
                          background:
                            hex === 'transparent'
                              ? 'repeating-conic-gradient(#d4d4d4 0 25%, #fff 0 50%) 50% / 10px 10px'
                              : hex,
                        }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="自定义画板填充"
                      value={ab.backgroundColor === 'transparent' ? '#ffffff' : ab.backgroundColor}
                      onChange={(e) => onPatchNodeData(single.id, { backgroundColor: e.target.value })}
                      className="w-6 h-6 rounded-lg border border-black/20 cursor-pointer p-0 bg-transparent"
                    />
                  </div>
                </div>

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] font-semibold uppercase ${mutedCls}`}>
                      描边 (Stroke)
                    </span>
                    <button
                      type="button"
                      title={hasAbStroke ? '移除描边' : '添加描边'}
                      onClick={() =>
                        onPatchNodeData(
                          single.id,
                          hasAbStroke
                            ? { stroke: 'transparent', strokeWidth: 0 }
                            : { stroke: '#e6e6e6', strokeWidth: 2 }
                        )
                      }
                      className="p-1 rounded hover:bg-current/10"
                    >
                      {hasAbStroke ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  {hasAbStroke && (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {SWATCHES.map((hex) => (
                          <button
                            key={`abs-${hex}`}
                            type="button"
                            onClick={() => onPatchNodeData(single.id, { stroke: hex })}
                            className={`w-5 h-5 rounded-md border border-black/20 ${
                              ab.stroke === hex ? 'ring-2 ring-[#0d99ff]' : ''
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <input
                          type="color"
                          value={normalizeHexColor(ab.stroke ?? '#e6e6e6') ?? '#e6e6e6'}
                          onChange={(e) => onPatchNodeData(single.id, { stroke: e.target.value })}
                          className="w-5 h-5 rounded border border-black/20 cursor-pointer p-0 bg-transparent"
                        />
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span>粗细</span>
                        <span className="font-mono">{ab.strokeWidth ?? 2} px</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={12}
                        value={ab.strokeWidth ?? 2}
                        onChange={(e) => onPatchNodeData(single.id, { strokeWidth: Number(e.target.value) })}
                        className="w-full"
                      />
                    </>
                  )}
                </div>

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] font-semibold uppercase ${mutedCls}`}>
                      效果 (Effects)
                    </span>
                    <button
                      type="button"
                      onClick={() => onPatchNodeData(single.id, { shadowEnabled: !ab.shadowEnabled })}
                      className="p-1 rounded hover:bg-current/10"
                    >
                      {ab.shadowEnabled ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className={`text-[11px] ${mutedCls}`}>
                    {ab.shadowEnabled ? '已开启画板投影 (Drop Shadow)' : '点击右侧 + 添加画板投影'}
                  </p>
                </div>

                <div className={`pt-3 border-t space-y-1.5 ${dividerCls}`}>
                  <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                    画板导出 (Export)
                  </span>
                  <button
                    type="button"
                    onClick={() => onArtboardAction(single.id, 'export-png')}
                    className="btn-tactile-primary w-full py-2 rounded-xl font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    导出画板 2× PNG
                  </button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onArtboardAction(single.id, 'flatten-to-canvas')}
                      className="studio-option py-1.5 flex items-center justify-center gap-1 text-[11px]"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[#0d99ff]" />
                      合成图片
                    </button>
                    <button
                      type="button"
                      onClick={() => onArtboardAction(single.id, 'send-to-mockup')}
                      className="studio-option py-1.5 flex items-center justify-center gap-1 text-[11px]"
                    >
                      <Smartphone className="w-3.5 h-3.5 text-[#0d99ff]" />
                      3D 样机
                    </button>
                  </div>
                </div>

                {renderLayerOrderRow(single.id, Boolean(ab.locked))}
              </>
            );
          })()}

          {/* 3. Single Vector Selected */}
          {single && single.type === 'vectorNode' && (() => {
            const vec = single.data as CanvasVectorNodeData;
            const isClosed = vec.shape === 'rect' || vec.shape === 'ellipse';
            const isLineLike = vec.shape === 'arrow' || vec.shape === 'line';
            return (
              <>
                <div className="space-y-2">
                  <span className="font-semibold text-xs flex items-center gap-1.5">
                    <Shapes className="w-3.5 h-3.5 text-[#0d99ff]" />
                    矢量图形属性
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {renderNumberField('X', singleX, (x) => onUpdateGeometry(single.id, { x }))}
                    {renderNumberField('Y', singleY, (y) => onUpdateGeometry(single.id, { y }))}
                    {renderNumberField('W', singleW, (width) => onUpdateGeometry(single.id, { width }), 20)}
                    {renderNumberField('H', singleH, (height) => onUpdateGeometry(single.id, { height }), 20)}
                  </div>
                </div>

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <div className="flex justify-between text-[11px]">
                    <span className="font-medium">不透明度 (Opacity)</span>
                    <span className="font-mono">{Math.round((vec.opacity ?? 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={vec.opacity ?? 1}
                    onChange={(e) => onPatchNodeData(single.id, { opacity: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>

                {isClosed && (
                  <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                    <span className="block font-medium text-[11px]">填充 (Fill)</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        title="无填充"
                        onClick={() => onPatchNodeData(single.id, { fill: 'transparent' })}
                        className={`w-5 h-5 rounded-md border ${
                          vec.fill === 'transparent' ? 'ring-2 ring-[#0d99ff]' : 'border-black/20'
                        }`}
                        style={{
                          background: 'repeating-conic-gradient(#d4d4d4 0 25%, #fff 0 50%) 50% / 8px 8px',
                        }}
                      />
                      {SWATCHES.map((hex) => (
                        <button
                          key={`vf-${hex}`}
                          type="button"
                          onClick={() => onPatchNodeData(single.id, { fill: hex })}
                          className={`w-5 h-5 rounded-md border border-black/20 ${
                            vec.fill === hex ? 'ring-2 ring-[#0d99ff]' : ''
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        value={vec.fill === 'transparent' ? '#0d99ff' : vec.fill}
                        onChange={(e) => onPatchNodeData(single.id, { fill: e.target.value })}
                        className="w-5 h-5 rounded border border-black/20 cursor-pointer p-0 bg-transparent"
                      />
                    </div>
                  </div>
                )}

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <span className="block font-medium text-[11px]">描边 (Stroke)</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SWATCHES.map((hex) => (
                      <button
                        key={`vs-${hex}`}
                        type="button"
                        onClick={() => onPatchNodeData(single.id, { stroke: hex })}
                        className={`w-5 h-5 rounded-md border border-black/20 ${
                          vec.stroke === hex ? 'ring-2 ring-[#0d99ff]' : ''
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={vec.stroke === 'transparent' ? '#0d99ff' : vec.stroke}
                      onChange={(e) => onPatchNodeData(single.id, { stroke: e.target.value })}
                      className="w-5 h-5 rounded border border-black/20 cursor-pointer p-0 bg-transparent"
                    />
                  </div>
                  <div className="flex justify-between text-[11px] pt-1">
                    <span>描边粗细</span>
                    <span className="font-mono">{vec.strokeWidth ?? 3} px</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={16}
                    value={vec.strokeWidth ?? 3}
                    onChange={(e) => onPatchNodeData(single.id, { strokeWidth: Number(e.target.value) })}
                    className="w-full"
                  />
                  {vec.shape === 'rect' && (
                    <div className="flex items-center justify-between pt-1">
                      <span>矩形圆角</span>
                      <button
                        type="button"
                        onClick={() =>
                          onPatchNodeData(single.id, { cornerRadius: vec.cornerRadius ? 0 : 12 })
                        }
                        className="studio-option py-1 px-2 text-[11px]"
                      >
                        {vec.cornerRadius ? '已开启 (12px)' : '直角 (0px)'}
                      </button>
                    </div>
                  )}
                  {isLineLike && (
                    <div className="flex items-center justify-between pt-1">
                      <span>末端箭头</span>
                      <button
                        type="button"
                        onClick={() =>
                          onPatchNodeData(single.id, {
                            shape: vec.arrowEnd === false ? 'arrow' : 'line',
                            arrowEnd: vec.arrowEnd === false,
                          })
                        }
                        className="studio-option py-1 px-2 text-[11px]"
                      >
                        {vec.arrowEnd !== false ? '带箭头' : '纯直线'}
                      </button>
                    </div>
                  )}
                </div>

                {renderLayerOrderRow(single.id, Boolean(vec.locked))}
              </>
            );
          })()}

          {/* 4. Single Text Selected */}
          {single && single.type === 'textNode' && (() => {
            const txt = single.data as CanvasTextNodeData;
            return (
              <>
                <div className="space-y-2">
                  <span className="font-semibold text-xs flex items-center gap-1.5">
                    <Type className="w-3.5 h-3.5 text-[#0d99ff]" />
                    文字属性 (Typography)
                  </span>
                  <textarea
                    rows={3}
                    value={txt.text}
                    onChange={(e) =>
                      onPatchNodeData(single.id, {
                        text: e.target.value,
                        title: e.target.value.slice(0, 14) || '文字',
                      })
                    }
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none focus:border-[#0d99ff] ${inputCls}`}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    {renderNumberField('X', singleX, (x) => onUpdateGeometry(single.id, { x }))}
                    {renderNumberField('Y', singleY, (y) => onUpdateGeometry(single.id, { y }))}
                    {renderNumberField('W', singleW, (width) => onUpdateGeometry(single.id, { width }), 60)}
                    {renderNumberField('H', singleH, (height) => onUpdateGeometry(single.id, { height }), 32)}
                  </div>
                </div>

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <div className="flex justify-between text-[11px]">
                    <span className="font-medium">字号 (Font Size)</span>
                    <span className="font-mono">{txt.fontSize} px</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[16, 24, 36, 56].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onPatchNodeData(single.id, { fontSize: sz })}
                        className={`py-1 rounded-md border text-[11px] ${
                          txt.fontSize === sz ? 'bg-[#0d99ff] border-[#0d99ff] text-white font-semibold' : 'studio-option'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={120}
                    value={txt.fontSize}
                    onChange={(e) => onPatchNodeData(single.id, { fontSize: Number(e.target.value) })}
                    className="w-full"
                  />

                  <div className="grid grid-cols-4 gap-1 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onPatchNodeData(single.id, {
                          fontWeight: txt.fontWeight === 'bold' ? 'normal' : 'bold',
                        })
                      }
                      className={`py-1.5 rounded-md border flex items-center justify-center ${
                        txt.fontWeight === 'bold' ? activeSoftBtnCls : 'studio-option'
                      }`}
                      title="加粗"
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPatchNodeData(single.id, { align: 'left' })}
                      className={`py-1.5 rounded-md border flex items-center justify-center ${
                        txt.align === 'left' ? activeSoftBtnCls : 'studio-option'
                      }`}
                    >
                      <AlignLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPatchNodeData(single.id, { align: 'center' })}
                      className={`py-1.5 rounded-md border flex items-center justify-center ${
                        txt.align === 'center' ? activeSoftBtnCls : 'studio-option'
                      }`}
                    >
                      <AlignCenter className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPatchNodeData(single.id, { align: 'right' })}
                      className={`py-1.5 rounded-md border flex items-center justify-center ${
                        txt.align === 'right' ? activeSoftBtnCls : 'studio-option'
                      }`}
                    >
                      <AlignRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <span className="block font-medium text-[11px]">文字颜色与底色</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SWATCHES.map((hex) => (
                      <button
                        key={`tc-${hex}`}
                        type="button"
                        onClick={() => onPatchNodeData(single.id, { color: hex })}
                        className={`w-5 h-5 rounded-md border border-black/20 ${
                          txt.color === hex ? 'ring-2 ring-[#0d99ff]' : ''
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={txt.color}
                      onChange={(e) => onPatchNodeData(single.id, { color: e.target.value })}
                      className="w-5 h-5 rounded border border-black/20 cursor-pointer p-0 bg-transparent"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1 pt-1">
                    {[
                      { label: '无底色', val: 'transparent' },
                      { label: '白底', val: '#ffffff' },
                      { label: '深底', val: '#1e1e1e' },
                    ].map((bg) => (
                      <button
                        key={bg.val}
                        type="button"
                        onClick={() => onPatchNodeData(single.id, { backgroundColor: bg.val })}
                        className={`py-1 rounded-md border text-[10px] ${
                          txt.backgroundColor === bg.val ? 'bg-[#0d99ff] border-[#0d99ff] text-white font-semibold' : 'studio-option'
                        }`}
                      >
                        {bg.label}
                      </button>
                    ))}
                  </div>
                </div>

                {renderLayerOrderRow(single.id, Boolean(txt.locked))}
              </>
            );
          })()}

          {/* 5. Single Image Selected -> Full Figma UI3 Image Properties */}
          {single && single.type === 'imageNode' && (() => {
            const img = single.data as CanvasImageNodeData;
            const imgOpacity = img.opacity ?? 1;
            const imgRadius = img.cornerRadius ?? 0;
            const imgRotation = img.rotation ?? 0;
            const imgBlend = img.blendMode ?? 'normal';
            const imgFit = img.fitMode ?? 'contain';
            const hasFill = Boolean(img.fill && img.fill !== 'transparent');
            const fillVisible = img.fillVisible !== false;
            const hasStroke = Boolean(img.stroke && img.stroke !== 'transparent' && (img.strokeWidth ?? 0) > 0);
            const strokeVisible = img.strokeVisible !== false;
            const shadowEnabled = Boolean(img.shadowEnabled);
            const blurPx = img.blur ?? 0;
            const aspectRatio = Math.max(0.05, singleW / Math.max(1, singleH));

            return (
              <>
                {/* Position & Layout */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-[#0d99ff]" />
                      位置与尺寸 (Position)
                    </span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${isDark ? 'bg-[#1f3952] text-[#7cc4fa]' : 'bg-[#e5f4ff] text-[#007be5]'}`}>
                      {img.sourceTag}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={img.title}
                    onChange={(e) => onPatchNodeData(single.id, { title: e.target.value })}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none focus:border-[#0d99ff] ${inputCls}`}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    {renderNumberField('X', singleX, (x) => onUpdateGeometry(single.id, { x }))}
                    {renderNumberField('Y', singleY, (y) => onUpdateGeometry(single.id, { y }))}
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="grid grid-cols-2 gap-1.5 flex-1">
                      {renderNumberField(
                        'W',
                        singleW,
                        (width) =>
                          onUpdateGeometry(
                            single.id,
                            lockAspect ? { width, height: Math.max(40, Math.round(width / aspectRatio)) } : { width }
                          ),
                        40
                      )}
                      {renderNumberField(
                        'H',
                        singleH,
                        (height) =>
                          onUpdateGeometry(
                            single.id,
                            lockAspect ? { width: Math.max(40, Math.round(height * aspectRatio)), height } : { height }
                          ),
                        40
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setLockAspect((v) => !v)}
                      title={lockAspect ? '已锁定宽高比' : '已解锁自由比例'}
                      className={`p-1.5 rounded-lg border shrink-0 ${
                        lockAspect ? activeSoftBtnCls : 'studio-option'
                      }`}
                    >
                      {lockAspect ? <Link2 className="w-3.5 h-3.5" /> : <Link2Off className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="flex-1">
                      {renderNumberField(
                        '∠',
                        imgRotation,
                        (rotation) => onPatchNodeData(single.id, { rotation: ((rotation % 360) + 360) % 360 }),
                        -360,
                        360
                      )}
                    </div>
                    <button
                      type="button"
                      title="旋转 90°"
                      onClick={() =>
                        onPatchNodeData(single.id, { rotation: (imgRotation + 90) % 360 })
                      }
                      className="studio-option p-1.5"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="水平翻转"
                      onClick={() => onPatchNodeData(single.id, { flipH: !img.flipH })}
                      className={`p-1.5 rounded-lg border ${img.flipH ? activeSoftBtnCls : 'studio-option'}`}
                    >
                      <FlipHorizontal className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="垂直翻转"
                      onClick={() => onPatchNodeData(single.id, { flipV: !img.flipV })}
                      className={`p-1.5 rounded-lg border ${img.flipV ? activeSoftBtnCls : 'studio-option'}`}
                    >
                      <FlipVertical className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className={`text-[10px] font-mono ${mutedCls}`}>
                    原始分辨率：{img.naturalWidth} × {img.naturalHeight} px
                  </p>
                </div>

                {/* Appearance */}
                <div className={`pt-3 border-t space-y-2.5 ${dividerCls}`}>
                  <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                    外观 (Appearance)
                  </span>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>不透明度 (Opacity)</span>
                      <span className="font-mono">{Math.round(imgOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={imgOpacity}
                      onChange={(e) => onPatchNodeData(single.id, { opacity: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>圆角 (Corner Radius)</span>
                      <span className="font-mono">{imgRadius} px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={120}
                      value={imgRadius}
                      onChange={(e) => onPatchNodeData(single.id, { cornerRadius: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <label className="flex items-center justify-between gap-2 text-[11px]">
                    <span>混合模式</span>
                    <select
                      value={imgBlend}
                      onChange={(e) =>
                        onPatchNodeData(single.id, { blendMode: e.target.value as BlendModeKind })
                      }
                      className={`px-2 py-1 rounded-lg border text-[11px] outline-none ${inputCls}`}
                    >
                      {BLEND_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Fill */}
                <div className={`pt-3 border-t space-y-2.5 ${dividerCls}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] font-semibold uppercase ${mutedCls}`}>
                      填充 (Fill)
                    </span>
                    <div className="flex items-center gap-0.5">
                      {hasFill && (
                        <button
                          type="button"
                          title={fillVisible ? '隐藏背景填充' : '显示背景填充'}
                          onClick={() => onPatchNodeData(single.id, { fillVisible: !fillVisible })}
                          className="p-1 rounded hover:bg-current/10"
                        >
                          {fillVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 opacity-60" />}
                        </button>
                      )}
                      <button
                        type="button"
                        title={hasFill ? '移除底色填充（恢复全透明）' : '添加底色填充'}
                        onClick={() =>
                          onPatchNodeData(
                            single.id,
                            hasFill
                              ? { fill: 'transparent', fillVisible: false }
                              : { fill: '#ffffff', fillVisible: true }
                          )
                        }
                        className="p-1 rounded hover:bg-current/10"
                      >
                        {hasFill ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'contain', label: '适应' },
                        { id: 'cover', label: '填满' },
                        { id: 'fill', label: '拉伸' },
                      ] as Array<{ id: ImageFitMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onPatchNodeData(single.id, { fitMode: m.id })}
                        className={`py-1 rounded-md border text-[11px] ${
                          imgFit === m.id ? activeSoftBtnCls : 'studio-option'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {hasFill && (
                    <div className="space-y-1.5">
                      <span className={`block text-[11px] ${mutedCls}`}>图像底色填充</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {SWATCHES.map((hex) => (
                          <button
                            key={`imf-${hex}`}
                            type="button"
                            onClick={() => onPatchNodeData(single.id, { fill: hex, fillVisible: true })}
                            className={`w-5 h-5 rounded-md border border-black/20 ${
                              img.fill === hex ? 'ring-2 ring-[#0d99ff]' : ''
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label="自定义图像底色填充"
                          value={normalizeHexColor(img.fill ?? '#ffffff') ?? '#ffffff'}
                          onChange={(e) => onPatchNodeData(single.id, { fill: e.target.value, fillVisible: true })}
                          className="w-5 h-5 rounded border border-black/20 cursor-pointer p-0 bg-transparent"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Stroke */}
                <div className={`pt-3 border-t space-y-2.5 ${dividerCls}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] font-semibold uppercase ${mutedCls}`}>
                      描边 (Stroke)
                    </span>
                    <div className="flex items-center gap-0.5">
                      {hasStroke && (
                        <button
                          type="button"
                          title={strokeVisible ? '隐藏描边' : '显示描边'}
                          onClick={() => onPatchNodeData(single.id, { strokeVisible: !strokeVisible })}
                          className="p-1 rounded hover:bg-current/10"
                        >
                          {strokeVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 opacity-60" />}
                        </button>
                      )}
                      <button
                        type="button"
                        title={hasStroke ? '移除描边' : '添加描边'}
                        onClick={() =>
                          onPatchNodeData(
                            single.id,
                            hasStroke
                              ? { stroke: 'transparent', strokeWidth: 0, strokeVisible: false }
                              : {
                                  stroke: '#0d99ff',
                                  strokeWidth: 2,
                                  strokeStyle: 'solid',
                                  strokeAlign: 'inside',
                                  strokeVisible: true,
                                }
                          )
                        }
                        className="p-1 rounded hover:bg-current/10"
                      >
                        {hasStroke ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {hasStroke && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {SWATCHES.map((hex) => (
                          <button
                            key={`ims-${hex}`}
                            type="button"
                            onClick={() => onPatchNodeData(single.id, { stroke: hex, strokeVisible: true })}
                            className={`w-5 h-5 rounded-md border border-black/20 ${
                              img.stroke === hex ? 'ring-2 ring-[#0d99ff]' : ''
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label="自定义描边颜色"
                          value={normalizeHexColor(img.stroke ?? '#0d99ff') ?? '#0d99ff'}
                          onChange={(e) => onPatchNodeData(single.id, { stroke: e.target.value, strokeVisible: true })}
                          className="w-5 h-5 rounded border border-black/20 cursor-pointer p-0 bg-transparent"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span>粗细 (Weight)</span>
                          <span className="font-mono">{img.strokeWidth ?? 2} px</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={24}
                          value={img.strokeWidth ?? 2}
                          onChange={(e) =>
                            onPatchNodeData(single.id, { strokeWidth: Number(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'inside', label: '内侧' },
                            { id: 'center', label: '居中' },
                            { id: 'outside', label: '外侧' },
                          ] as Array<{ id: StrokeAlignKind; label: string }>
                        ).map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => onPatchNodeData(single.id, { strokeAlign: a.id })}
                            className={`py-1 rounded-md border text-[10px] ${
                              (img.strokeAlign ?? 'inside') === a.id ? activeSoftBtnCls : 'studio-option'
                            }`}
                          >
                            {a.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'solid', label: '实线' },
                            { id: 'dashed', label: '虚线' },
                            { id: 'dotted', label: '点线' },
                          ] as Array<{ id: StrokeStyleKind; label: string }>
                        ).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => onPatchNodeData(single.id, { strokeStyle: s.id })}
                            className={`py-1 rounded-md border text-[10px] ${
                              (img.strokeStyle ?? 'solid') === s.id ? activeSoftBtnCls : 'studio-option'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Effects */}
                <div className={`pt-3 border-t space-y-2.5 ${dividerCls}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[10px] font-semibold uppercase flex items-center gap-1 ${mutedCls}`}>
                      <Sparkles className="w-3 h-3 text-[#0d99ff]" />
                      效果 (Effects)
                    </span>
                    <button
                      type="button"
                      title={shadowEnabled ? '移除投影' : '添加投影 (Drop Shadow)'}
                      onClick={() =>
                        onPatchNodeData(
                          single.id,
                          shadowEnabled
                            ? { shadowEnabled: false }
                            : {
                                shadowEnabled: true,
                                shadowX: img.shadowX ?? 0,
                                shadowY: img.shadowY ?? 10,
                                shadowBlur: img.shadowBlur ?? 24,
                                shadowColor: img.shadowColor ?? '#000000',
                                shadowOpacity: img.shadowOpacity ?? 0.25,
                              }
                        )
                      }
                      className="p-1 rounded hover:bg-current/10"
                    >
                      {shadowEnabled ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {shadowEnabled && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-1.5">
                        {renderNumberField('X', img.shadowX ?? 0, (shadowX) => onPatchNodeData(single.id, { shadowX }), -32, 32)}
                        {renderNumberField('Y', img.shadowY ?? 10, (shadowY) => onPatchNodeData(single.id, { shadowY }), -32, 32)}
                        {renderNumberField('模糊', img.shadowBlur ?? 24, (shadowBlur) => onPatchNodeData(single.id, { shadowBlur }), 0, 64)}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label="投影颜色"
                          value={normalizeHexColor(img.shadowColor ?? '#000000') ?? '#000000'}
                          onChange={(e) => onPatchNodeData(single.id, { shadowColor: e.target.value })}
                          className="w-6 h-6 rounded border border-black/20 cursor-pointer p-0 bg-transparent shrink-0"
                        />
                        <div className="flex-1 space-y-0.5">
                          <div className="flex justify-between text-[10px]">
                            <span>投影浓度</span>
                            <span className="font-mono">{Math.round((img.shadowOpacity ?? 0.25) * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={1}
                            step={0.05}
                            value={img.shadowOpacity ?? 0.25}
                            onChange={(e) =>
                              onPatchNodeData(single.id, { shadowOpacity: Number(e.target.value) })
                            }
                            className="w-full"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>图层模糊 (Layer Blur)</span>
                      <span className="font-mono">{blurPx} px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      value={blurPx}
                      onChange={(e) => onPatchNodeData(single.id, { blur: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>

                {/* Export */}
                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                    导出 (Export)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="导出倍率"
                      value={exportScale}
                      onChange={(e) => setExportScale(Number(e.target.value) as 1 | 2 | 3)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] outline-none ${inputCls}`}
                    >
                      <option value={1}>1x</option>
                      <option value={2}>2x</option>
                      <option value={3}>3x</option>
                    </select>
                    <select
                      aria-label="导出格式"
                      value={exportFormat}
                      onChange={(e) => setExportFormat(e.target.value as 'png' | 'jpeg' | 'webp')}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] uppercase outline-none ${inputCls}`}
                    >
                      <option value="png">PNG</option>
                      <option value="jpeg">JPG</option>
                      <option value="webp">WebP</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onExportStyledImage(single.id, { scale: exportScale, format: exportFormat })
                    }
                    className="btn-tactile-primary w-full py-2 rounded-xl font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    导出 {img.title || '图片'} ({exportScale}× {exportFormat.toUpperCase()})
                  </button>
                  <button
                    type="button"
                    onClick={() => onImageAction(single.id, 'download')}
                    className="studio-option w-full py-1.5 flex items-center justify-center gap-1 text-[11px]"
                  >
                    下载原始未修改文件
                  </button>
                </div>

                {renderLayerOrderRow(single.id, Boolean(img.locked))}
              </>
            );
          })()}

          {/* 6. Multi-Selection Properties & Batch Tools */}
          {selectedNodes.length >= 2 && (
            <>
              <div className="space-y-2.5">
                <span className="font-semibold text-xs flex items-center gap-1.5">
                  <Group className="w-3.5 h-3.5 text-[#0d99ff]" />
                  多选对齐（已选 {selectedNodes.length} 项）
                </span>
                <div className="grid grid-cols-6 gap-1">
                  <button type="button" title="左对齐" onClick={() => onAlignSelected('left')} className="studio-option py-1.5 flex items-center justify-center">
                    <AlignStartVertical className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" title="水平居中" onClick={() => onAlignSelected('center-x')} className="studio-option py-1.5 flex items-center justify-center">
                    <AlignCenterVertical className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" title="右对齐" onClick={() => onAlignSelected('right')} className="studio-option py-1.5 flex items-center justify-center">
                    <AlignEndVertical className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" title="顶对齐" onClick={() => onAlignSelected('top')} className="studio-option py-1.5 flex items-center justify-center">
                    <AlignStartHorizontal className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" title="垂直居中" onClick={() => onAlignSelected('center-y')} className="studio-option py-1.5 flex items-center justify-center">
                    <AlignCenterHorizontal className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" title="底对齐" onClick={() => onAlignSelected('bottom')} className="studio-option py-1.5 flex items-center justify-center">
                    <AlignEndHorizontal className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onArrangeGrid(true)}
                  className="studio-option w-full py-1.5 flex items-center justify-center gap-1.5"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[#0d99ff]" />
                  整齐网格排列
                </button>
              </div>

              {selectedImages.length >= 2 && (
                <div className={`pt-3 border-t space-y-1.5 ${dividerCls}`}>
                  <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                    多图批量操作 ({selectedImages.length} 张图片)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPsBatch(
                        selectedImages.map((n) => (n.data as CanvasImageNodeData).file)
                      )
                    }
                    className="btn-tactile-primary w-full py-2 rounded-xl font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    在 PS 中合并图层
                  </button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenCollage(selectedImages.map(toInlineTarget))}
                      className="studio-option py-1.5 flex items-center justify-center gap-1"
                    >
                      <Grid2x2 className="w-3.5 h-3.5 text-[#0d99ff]" />
                      多图拼接
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCompressBatch(selectedImages.map(toInlineTarget))}
                      className="studio-option py-1.5 flex items-center justify-center gap-1"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[#0d99ff]" />
                      批量压缩
                    </button>
                  </div>
                </div>
              )}

              <div className={`pt-3 border-t ${dividerCls}`}>
                <button
                  type="button"
                  onClick={() => onDelete(selectedNodes.map((n) => n.id))}
                  className="studio-option w-full py-1.5 text-rose-500 flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  删除选中图层 ({selectedNodes.length})
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
};
