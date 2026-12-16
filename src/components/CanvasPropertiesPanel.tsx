import React, { useEffect, useState } from 'react';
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
  Copy,
  Download,
  FileDown,
  Frame,
  GitBranch,
  Grid2x2,
  Group,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  LayoutGrid,
  Lock,
  Map as MapIcon,
  Maximize2,
  Minus,
  Moon,
  Paintbrush,
  PanelRightClose,
  PenTool,
  Plus,
  RotateCcw,
  Settings2,
  Shapes,
  Smartphone,
  Sun,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import type {
  AiGenerationMode,
  AiImageGenerateResult,
  AiImageProviderConfig,
} from '../services/aiImageGenerator';
import type {
  ArtboardActionKind,
  CanvasActionKind,
  CanvasApplyPayload,
  CanvasArtboardNodeData,
  CanvasImageNodeData,
  CanvasInteractionMode,
  CanvasTextNodeData,
  CanvasVectorNodeData,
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
  nodes: InspectableNode[];
  selectedNodes: InspectableNode[];
  uiTheme: CanvasUiTheme;
  effectiveCanvasBg: string;
  customCanvasBg: string | null;
  zoomPct: number;
  showMinimap: boolean;
  showEdges: boolean;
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
  onFitView: () => void;
  onToggleTheme: () => void;
  onSetCustomBg: (hex: string | null) => void;
  onToggleMinimap: () => void;
  onToggleEdges: () => void;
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

export const CanvasPropertiesPanel: React.FC<CanvasPropertiesPanelProps> = ({
  nodes,
  selectedNodes,
  uiTheme,
  effectiveCanvasBg,
  customCanvasBg,
  zoomPct,
  showMinimap,
  showEdges,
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
  onFitView,
  onToggleTheme,
  onSetCustomBg,
  onToggleMinimap,
  onToggleEdges,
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

  useEffect(() => {
    setHexDraft(effectiveCanvasBg);
  }, [effectiveCanvasBg]);

  const cardCls = isDark
    ? 'bg-[#2c2c2c]/98 border-[#3e3e3e] text-[#f5f5f5] shadow-[0_6px_24px_rgba(0,0,0,0.48),0_0_0_0.5px_rgba(255,255,255,0.08)] canvas-dark'
    : 'bg-[#ffffff]/98 border-[#e6e6e6] text-[#1e1e1e] shadow-[0_2px_12px_rgba(0,0,0,0.08),0_0_0_0.5px_rgba(0,0,0,0.06)]';
  const dividerCls = isDark ? 'border-[#3c3c3c]' : 'border-[#ebebeb]';
  const mutedCls = isDark ? 'text-[#a3a3a3]' : 'text-[#6e6e6e]';
  const inputCls = isDark
    ? 'bg-[#383838] border-[#4a4a4a] text-[#f5f5f5]'
    : 'bg-[#f5f5f5] border-[#e6e6e6] text-[#1e1e1e]';
  const activeSoftBtnCls = isDark
    ? 'bg-[#1f3952] border-[#0d99ff] text-[#7cc4fa]'
    : 'bg-[#e5f4ff] border-[#0d99ff] text-[#007be5]';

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
    min?: number
  ) => (
    <label className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] ${inputCls}`}>
      <span className={`font-mono text-[10px] ${mutedCls}`}>{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (!Number.isFinite(parsed)) return;
          onCommit(min !== undefined ? Math.max(min, Math.round(parsed)) : Math.round(parsed));
        }}
        className="w-full bg-transparent outline-none font-mono text-[11px] tabular-nums"
      />
    </label>
  );

  const renderLayerOrderRow = (nodeId: string, locked: boolean) => (
    <div className="space-y-2 pt-2 border-t border-current/10">
      <span className={`block text-[10px] font-semibold uppercase tracking-wide ${mutedCls}`}>
        图层顺序与操作
      </span>
      <div className="grid grid-cols-4 gap-1">
        <button type="button" onClick={() => onReorderLayer(nodeId, 'top')} className="studio-option py-1 flex items-center justify-center gap-0.5 text-[10px]" title="置于顶层">
          <ArrowUpToLine className="w-3 h-3" />置顶
        </button>
        <button type="button" onClick={() => onReorderLayer(nodeId, 'up')} className="studio-option py-1 flex items-center justify-center gap-0.5 text-[10px]" title="上移一层">
          <ArrowUp className="w-3 h-3" />上移
        </button>
        <button type="button" onClick={() => onReorderLayer(nodeId, 'down')} className="studio-option py-1 flex items-center justify-center gap-0.5 text-[10px]" title="下移一层">
          <ArrowDown className="w-3 h-3" />下移
        </button>
        <button type="button" onClick={() => onReorderLayer(nodeId, 'bottom')} className="studio-option py-1 flex items-center justify-center gap-0.5 text-[10px]" title="置于底层">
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
      {/* Top Right Utility Header (3D Mockup, Zoom, Theme, AI Config, Collapse) */}
      <div className={`px-2.5 py-2 border-b flex items-center justify-between gap-1 shrink-0 ${dividerCls}`}>
        <button
          type="button"
          onClick={onOpenMockup}
          title="打开 3D 样机工作室（选中单张图片时自动载入）"
          className="px-2.5 py-1.5 rounded-lg bg-[#0d99ff] hover:bg-[#007be5] text-white text-[11px] font-semibold flex items-center gap-1 shadow-sm shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5" />
          3D 样机
        </button>

        <div className="flex items-center gap-0.5">
          <button type="button" onClick={onZoomOut} title="缩小" className={`p-1 rounded-md ${isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]'}`}>
            <Minus className="w-3 h-3" />
          </button>
          <button type="button" onClick={onFitView} title="适应画布" className="px-1 py-0.5 rounded text-[10px] font-mono min-w-[38px] text-center">
            {zoomPct}%
          </button>
          <button type="button" onClick={onZoomIn} title="放大" className={`p-1 rounded-md ${isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]'}`}>
            <Plus className="w-3 h-3" />
          </button>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            title={isDark ? '切换到浅色主题' : '切换到深色主题'}
            className={`p-1.5 rounded-lg ${isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]'}`}
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-[#0d99ff]" />}
          </button>
          <button
            type="button"
            onClick={() =>
              onSwitchInlinePanel(inlinePanel?.kind === 'ai-settings' ? null : { kind: 'ai-settings' })
            }
            title="AI 生图接口配置"
            className={`relative p-1.5 rounded-lg ${isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]'}`}
          >
            <Settings2 className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span
              className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                aiConfig.provider === 'mock-demo' ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
          </button>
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
        /* Mode B: Figma Context-Sensitive Properties Inspector */
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
          {/* 1. No Selection -> Pen Properties (when active) + Canvas / Page Properties */}
          {selectedNodes.length === 0 && (
            <>
              {interactionMode === 'pen' && (
                <div className={`pb-3 border-b space-y-2.5 ${dividerCls}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs flex items-center gap-1.5">
                      <PenTool className="w-3.5 h-3.5 text-[#0d99ff]" />
                      画笔属性 (Pen)
                    </span>
                  </div>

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

                  <p className={`text-[10px] leading-relaxed ${mutedCls}`}>
                    直接在画布绘制，再次点击底部画笔或任意工具即可切换
                  </p>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs flex items-center gap-1.5">
                    <Paintbrush className="w-3.5 h-3.5 text-[#0d99ff]" />
                    画布属性 (Page)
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

              <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                  外观与视图
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (isDark) onToggleTheme();
                    }}
                    className={`py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 ${
                      !isDark ? activeSoftBtnCls : 'studio-option'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    浅色界面
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isDark) onToggleTheme();
                    }}
                    className={`py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 ${
                      isDark ? activeSoftBtnCls : 'studio-option'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    深色界面
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    aria-pressed={showMinimap}
                    onClick={onToggleMinimap}
                    className="studio-option py-1.5 flex items-center justify-center gap-1 text-[11px]"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    小地图
                  </button>
                  <button
                    type="button"
                    aria-pressed={showEdges}
                    onClick={onToggleEdges}
                    className="studio-option py-1.5 flex items-center justify-center gap-1 text-[11px]"
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    衍生连线
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={onFitView}
                    className="studio-option py-1.5 flex items-center justify-center gap-1 text-[11px]"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    适应屏幕
                  </button>
                  <button
                    type="button"
                    disabled={nodes.length === 0}
                    onClick={() => onArrangeGrid(false)}
                    className="studio-option py-1.5 flex items-center justify-center gap-1 text-[11px]"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    整理网格
                  </button>
                </div>
              </div>

              <div className={`pt-3 border-t space-y-1.5 ${dividerCls}`}>
                <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                  快捷提示
                </span>
                <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
                  点击画布任意元素即可在右侧调整属性；选中图片后，图片上方会自动出现快捷编辑工具栏。
                </p>
              </div>
            </>
          )}

          {/* 2. Single Artboard Selected */}
          {single && single.type === 'artboardNode' && (() => {
            const ab = single.data as CanvasArtboardNodeData;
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
                  <div className="flex justify-between text-[11px]">
                    <span className="font-medium">圆角 (Corner Radius)</span>
                    <span className="font-mono">{ab.cornerRadius ?? 0} px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={48}
                    value={ab.cornerRadius ?? 0}
                    onChange={(e) => onPatchNodeData(single.id, { cornerRadius: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <span className="block font-medium text-[11px]">画板填充 (Fill)</span>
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
                              ? 'repeating-conic-gradient(#d8dae6 0 25%, #fff 0 50%) 50% / 10px 10px'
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

                <div className={`pt-3 border-t space-y-1.5 ${dividerCls}`}>
                  <span className={`block text-[10px] font-semibold uppercase ${mutedCls}`}>
                    画板导出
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
                          background: 'repeating-conic-gradient(#d8dae6 0 25%, #fff 0 50%) 50% / 8px 8px',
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

          {/* 5. Single Image Selected */}
          {single && single.type === 'imageNode' && (() => {
            const img = single.data as CanvasImageNodeData;
            return (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-[#0d99ff]" />
                      图片属性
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
                    {renderNumberField('W', singleW, (width) => onUpdateGeometry(single.id, { width }), 40)}
                    {renderNumberField('H', singleH, (height) => onUpdateGeometry(single.id, { height }), 40)}
                  </div>
                  <p className={`text-[11px] font-mono ${mutedCls}`}>
                    原始分辨率：{img.naturalWidth} × {img.naturalHeight} px
                  </p>
                </div>

                <div className={`pt-3 border-t space-y-2 ${dividerCls}`}>
                  <button
                    type="button"
                    onClick={() => onImageAction(single.id, 'download')}
                    className="btn-tactile-dark w-full py-2 rounded-xl font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    下载原图
                  </button>
                  <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
                    图片编辑工具（裁切、抠图、高清修复、压缩、快捷工具、AI 衍生、PS 精修、3D 样机）位于选中图片正上方的浮动工具栏。
                  </p>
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
