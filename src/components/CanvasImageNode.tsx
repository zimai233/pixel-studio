import React, { memo, useEffect, useRef, useState } from 'react';
import {
  Handle,
  NodeResizer,
  NodeToolbar,
  Position,
  useNodesStore,
  type NodeProps,
} from '@xyflow/react';
import {
  Check,
  Copy,
  Crop,
  Download,
  FileDown,
  Lock,
  Palette,
  Scissors,
  Smartphone,
  Sparkles,
  Trash2,
  Unlock,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import type { CanvasActionKind, CanvasImageNodeData, NormalizedCropRect } from '../types/canvas';
import { clampNormalizedCropRect } from '../utils/quickImageOps';

type DragHandleKind = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e';

const CROP_PRESETS: Array<{ label: string; ratio: number | null }> = [
  { label: '自由', ratio: null },
  { label: '1:1', ratio: 1 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '16:9', ratio: 16 / 9 },
  { label: '9:16', ratio: 9 / 16 },
];

export const CanvasImageNode: React.FC<NodeProps> = memo(({ id, data, selected }) => {
  const nodeData = data as CanvasImageNodeData;
  const isDark = nodeData.uiTheme === 'dark';
  const activeTool = nodeData.activeInlineTool ?? null;
  const isCropping = Boolean(nodeData.isCropping);
  const selectedCount = useNodesStore((s) => s.nodes.filter((n) => n.selected).length);
  const showSingleToolbar = Boolean((selected && selectedCount === 1) || isCropping);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const [cropRect, setCropRect] = useState<NormalizedCropRect>({ x: 0.08, y: 0.08, width: 0.84, height: 0.84 });
  const dragSessionRef = useRef<{
    kind: DragHandleKind;
    startClientX: number;
    startClientY: number;
    startRect: NormalizedCropRect;
  } | null>(null);

  useEffect(() => {
    if (isCropping) {
      setCropRect({ x: 0.08, y: 0.08, width: 0.84, height: 0.84 });
    }
  }, [isCropping]);

  useEffect(() => {
    if (!isCropping) return;
    const onPointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      const box = frameRef.current?.getBoundingClientRect();
      if (!session || !box || box.width <= 0 || box.height <= 0) return;

      const dx = (e.clientX - session.startClientX) / box.width;
      const dy = (e.clientY - session.startClientY) / box.height;
      const s = session.startRect;
      const minSpan = 0.08;

      if (session.kind === 'move') {
        const nx = Math.min(1 - s.width, Math.max(0, s.x + dx));
        const ny = Math.min(1 - s.height, Math.max(0, s.y + dy));
        setCropRect({ ...s, x: nx, y: ny });
        return;
      }

      let left = s.x;
      let top = s.y;
      let right = s.x + s.width;
      let bottom = s.y + s.height;

      if (session.kind.includes('w')) left = Math.min(right - minSpan, Math.max(0, s.x + dx));
      if (session.kind.includes('e')) right = Math.max(left + minSpan, Math.min(1, s.x + s.width + dx));
      if (session.kind.includes('n')) top = Math.min(bottom - minSpan, Math.max(0, s.y + dy));
      if (session.kind.includes('s')) bottom = Math.max(top + minSpan, Math.min(1, s.y + s.height + dy));

      setCropRect(
        clampNormalizedCropRect({
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
        })
      );
    };

    const onPointerUp = () => {
      dragSessionRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [isCropping]);

  const startCropDrag = (kind: DragHandleKind) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    dragSessionRef.current = {
      kind,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: cropRect,
    };
  };

  const applyCropAspect = (ratio: number | null) => {
    if (!ratio) {
      setCropRect({ x: 0.05, y: 0.05, width: 0.9, height: 0.9 });
      return;
    }
    const imgAspect = nodeData.naturalWidth / Math.max(1, nodeData.naturalHeight);
    // Normalize target ratio relative to image frame aspect
    const normRatio = ratio / imgAspect;
    let w = 0.84;
    let h = w / normRatio;
    if (h > 0.88) {
      h = 0.88;
      w = h * normRatio;
    }
    if (w > 0.92) {
      w = 0.92;
      h = w / normRatio;
    }
    setCropRect(
      clampNormalizedCropRect({
        x: (1 - w) / 2,
        y: (1 - h) / 2,
        width: w,
        height: h,
      })
    );
  };

  const trigger = (action: CanvasActionKind) => {
    nodeData.onAction?.(id, action);
  };

  const toolbarBg = isDark
    ? 'bg-[#1c1e2d]/96 border-[#343952] text-[#eceeff] shadow-[0_14px_38px_-10px_rgba(0,0,0,0.65)]'
    : 'bg-[#ffffff]/96 border-[#dcdde9] text-[#202132] shadow-[0_12px_34px_-10px_rgba(32,33,50,0.28)]';

  const pillCls = (isActive: boolean) =>
    isActive
      ? 'px-2 py-1 rounded-lg bg-[#635bdf] text-white font-semibold flex items-center gap-1 transition shadow-sm'
      : isDark
        ? 'px-2 py-1 rounded-lg hover:bg-[#2a2e45] text-[#e2e4fb] font-medium flex items-center gap-1 transition'
        : 'px-2 py-1 rounded-lg hover:bg-[#eeedff] hover:text-[#554cca] font-medium flex items-center gap-1 transition';

  const iconBtnCls = isDark
    ? 'p-1.5 rounded-lg hover:bg-[#2a2e45] text-[#aab0cc] transition'
    : 'p-1.5 rounded-lg hover:bg-[#f3f4fa] text-[#585c74] transition';

  return (
    <div className="relative w-full h-full group select-none">
      <NodeResizer
        isVisible={Boolean(selected && !nodeData.locked && !isCropping)}
        keepAspectRatio
        minWidth={120}
        minHeight={90}
        lineClassName="!border-[#5f56da]"
        handleClassName="!w-2.5 !h-2.5 !bg-white !border-2 !border-[#5f56da] !rounded-sm"
      />

      {/* Figma-style screen-space floating action toolbar */}
      <NodeToolbar
        isVisible={showSingleToolbar}
        position={Position.Top}
        offset={14}
        className="nodrag nopan"
      >
        {isCropping ? (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl backdrop-blur border text-[11px] ${toolbarBg}`}
          >
            <span className="font-semibold text-[#6c65f2] px-1">画布裁切</span>
            {CROP_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyCropAspect(preset.ratio)}
                className={pillCls(false)}
              >
                {preset.label}
              </button>
            ))}
            <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />
            <button
              type="button"
              onClick={() => nodeData.onCropConfirm?.(id, cropRect)}
              className="px-2.5 py-1 rounded-lg bg-[#635bdf] text-white font-semibold flex items-center gap-1 hover:brightness-105"
            >
              <Check className="w-3.5 h-3.5" />
              确认裁切
            </button>
            <button
              type="button"
              onClick={() => nodeData.onCropCancel?.()}
              className={pillCls(false)}
            >
              <X className="w-3.5 h-3.5" />
              取消
            </button>
          </div>
        ) : (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`flex flex-wrap items-center gap-1 px-2 py-1.5 rounded-xl backdrop-blur border text-[11px] ${toolbarBg}`}
          >
            <button
              type="button"
              onClick={() => trigger('crop')}
              className={pillCls(false)}
              title="在画布上直接裁切 (C)"
            >
              <Crop className="w-3.5 h-3.5 text-[#6c65f2]" />
              裁切
            </button>
            <button
              type="button"
              onClick={() => trigger('matting')}
              className={pillCls(activeTool === 'matting')}
            >
              <Scissors className={`w-3.5 h-3.5 ${activeTool === 'matting' ? 'text-white' : 'text-[#6c65f2]'}`} />
              抠图
            </button>
            <button
              type="button"
              onClick={() => trigger('restore')}
              className={pillCls(activeTool === 'restore')}
            >
              <Sparkles className={`w-3.5 h-3.5 ${activeTool === 'restore' ? 'text-white' : 'text-[#6c65f2]'}`} />
              高清修复
            </button>
            <button
              type="button"
              onClick={() => trigger('compress')}
              className={pillCls(activeTool === 'compress')}
            >
              <FileDown className={`w-3.5 h-3.5 ${activeTool === 'compress' ? 'text-white' : 'text-[#6c65f2]'}`} />
              压缩
            </button>
            <button
              type="button"
              onClick={() => trigger('quick')}
              className={pillCls(activeTool === 'quick')}
            >
              <Wrench className={`w-3.5 h-3.5 ${activeTool === 'quick' ? 'text-white' : 'text-[#6c65f2]'}`} />
              快捷工具
            </button>
            <button
              type="button"
              onClick={() => trigger('ai-img2img')}
              className={
                activeTool === 'ai-img2img'
                  ? 'px-2 py-1 rounded-lg bg-[#635bdf] text-white font-semibold flex items-center gap-1 ring-2 ring-[#a59fff] transition'
                  : 'px-2 py-1 rounded-lg bg-gradient-to-r from-[#6e67f5] to-[#8a5cf6] text-white font-medium flex items-center gap-1 shadow-sm hover:brightness-105 transition'
              }
            >
              <Wand2 className="w-3.5 h-3.5" />
              AI 衍生
            </button>

            <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />

            <button
              type="button"
              title="进入全屏 PS 专业编辑器"
              onClick={() => trigger('ps')}
              className={
                isDark
                  ? 'px-2 py-1 rounded-lg bg-[#2b2954] text-[#c7c2ff] hover:bg-[#38346e] font-semibold flex items-center gap-1 transition'
                  : 'px-2 py-1 rounded-lg bg-[#eeedff] text-[#554cca] hover:bg-[#e1dfff] font-semibold flex items-center gap-1 transition'
              }
            >
              <Palette className="w-3.5 h-3.5" />
              PS 精修
            </button>
            <button
              type="button"
              title="在 3D 样机工作室中展示"
              onClick={() => trigger('mockup')}
              className={
                isDark
                  ? 'px-2 py-1 rounded-lg bg-[#25293e] text-[#dbe0ff] hover:bg-[#313652] font-medium flex items-center gap-1 transition'
                  : 'px-2 py-1 rounded-lg bg-[#f3f4fa] text-[#353852] hover:bg-[#eeedff] font-medium flex items-center gap-1 transition'
              }
            >
              <Smartphone className="w-3.5 h-3.5 text-[#6c65f2]" />
              3D 样机
            </button>

            <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />

            <button
              type="button"
              title="复制副本 (Ctrl+D)"
              onClick={() => trigger('duplicate')}
              className={iconBtnCls}
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="下载原图"
              onClick={() => trigger('download')}
              className={iconBtnCls}
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title={nodeData.locked ? '解锁位置/大小' : '锁定位置/大小'}
              onClick={() => trigger('toggle-lock')}
              className={iconBtnCls}
            >
              {nodeData.locked ? (
                <Lock className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Unlock className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              title="删除图片 (Del)"
              onClick={() => trigger('delete')}
              className={
                isDark
                  ? 'p-1.5 rounded-lg hover:bg-rose-500/20 text-[#aab0cc] hover:text-rose-400 transition'
                  : 'p-1.5 rounded-lg hover:bg-rose-50 text-[#585c74] hover:text-rose-600 transition'
              }
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </NodeToolbar>

      {/* Top Figma frame label */}
      <div className="absolute -top-6 left-0 right-0 flex items-center justify-between gap-1.5 pointer-events-none">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`text-[11px] font-medium truncate ${
              selected
                ? 'text-[#7c75ff]'
                : isDark
                  ? 'text-[#9ea4c2] group-hover:text-[#eceeff]'
                  : 'text-[#676b82] group-hover:text-[#202132]'
            }`}
          >
            {nodeData.title}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-medium shrink-0 ${
              isDark ? 'bg-[#2a2d45] text-[#bcb7ff]' : 'bg-[#eeedff] text-[#554cca]'
            }`}
          >
            {nodeData.sourceTag}
          </span>
        </div>
        {nodeData.locked && (
          <Lock className="w-3 h-3 text-amber-500 shrink-0" />
        )}
      </div>

      {/* Truly Transparent Image Frame (no checkerboard!) */}
      <div
        ref={frameRef}
        onDoubleClick={() => {
          if (!isCropping) trigger('ps');
        }}
        title="单击选中弹出工具栏，双击直接进入 PS 精修"
        className={`relative w-full h-full rounded-lg overflow-hidden bg-transparent transition-shadow ${
          selected || isCropping
            ? 'ring-2 ring-[#5f56da]'
            : isDark
              ? 'group-hover:ring-1 group-hover:ring-[#7a73f0]/75'
              : 'group-hover:ring-1 group-hover:ring-[#9e98f6]/75'
        }`}
      >
        <img
          src={nodeData.url}
          alt={nodeData.title}
          draggable={false}
          className="w-full h-full object-contain pointer-events-none"
        />

        {/* Interactive On-Canvas Crop Overlay */}
        {isCropping && (
          <div
            className="nodrag nopan absolute inset-0"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div
              onPointerDown={startCropDrag('move')}
              style={{
                left: `${cropRect.x * 100}%`,
                top: `${cropRect.y * 100}%`,
                width: `${cropRect.width * 100}%`,
                height: `${cropRect.height * 100}%`,
                boxShadow: '0 0 0 9999px rgba(15, 16, 26, 0.54)',
              }}
              className="absolute border-2 border-white cursor-move"
            >
              {/* Rule-of-thirds lines */}
              <div className="absolute inset-x-0 top-1/3 border-t border-white/40 pointer-events-none" />
              <div className="absolute inset-x-0 top-2/3 border-t border-white/40 pointer-events-none" />
              <div className="absolute inset-y-0 left-1/3 border-l border-white/40 pointer-events-none" />
              <div className="absolute inset-y-0 left-2/3 border-l border-white/40 pointer-events-none" />

              {/* 4 Corner Handles */}
              <div
                onPointerDown={startCropDrag('nw')}
                className="absolute -left-1.5 -top-1.5 w-3 h-3 bg-white border-2 border-[#5f56da] rounded-sm cursor-nwse-resize"
              />
              <div
                onPointerDown={startCropDrag('ne')}
                className="absolute -right-1.5 -top-1.5 w-3 h-3 bg-white border-2 border-[#5f56da] rounded-sm cursor-nesw-resize"
              />
              <div
                onPointerDown={startCropDrag('sw')}
                className="absolute -left-1.5 -bottom-1.5 w-3 h-3 bg-white border-2 border-[#5f56da] rounded-sm cursor-nesw-resize"
              />
              <div
                onPointerDown={startCropDrag('se')}
                className="absolute -right-1.5 -bottom-1.5 w-3 h-3 bg-white border-2 border-[#5f56da] rounded-sm cursor-nwse-resize"
              />

              {/* 4 Edge Handles */}
              <div
                onPointerDown={startCropDrag('n')}
                className="absolute left-1/2 -translate-x-1/2 -top-1.5 w-5 h-2 bg-white border border-[#5f56da] rounded-full cursor-ns-resize"
              />
              <div
                onPointerDown={startCropDrag('s')}
                className="absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-5 h-2 bg-white border border-[#5f56da] rounded-full cursor-ns-resize"
              />
              <div
                onPointerDown={startCropDrag('w')}
                className="absolute top-1/2 -translate-y-1/2 -left-1.5 w-2 h-5 bg-white border border-[#5f56da] rounded-full cursor-ew-resize"
              />
              <div
                onPointerDown={startCropDrag('e')}
                className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2 h-5 bg-white border border-[#5f56da] rounded-full cursor-ew-resize"
              />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Dimension Pill */}
      {(selected || isCropping) && (
        <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#5f56da] text-white text-[10px] font-mono whitespace-nowrap shadow-sm pointer-events-none">
          {isCropping
            ? `${Math.round(cropRect.width * nodeData.naturalWidth)} × ${Math.round(cropRect.height * nodeData.naturalHeight)} (裁切)`
            : `${nodeData.naturalWidth} × ${nodeData.naturalHeight}`}
        </div>
      )}

      <Handle
        type="target"
        position={Position.Left}
        className="!w-2 !h-2 !opacity-0 !border-0 !bg-transparent pointer-events-none"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2 !h-2 !opacity-0 !border-0 !bg-transparent pointer-events-none"
      />
    </div>
  );
});

CanvasImageNode.displayName = 'CanvasImageNode';
