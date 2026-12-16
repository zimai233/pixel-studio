import React, { memo } from 'react';
import {
  Handle,
  NodeResizer,
  NodeToolbar,
  Position,
  useNodesStore,
  type NodeProps,
} from '@xyflow/react';
import {
  Copy,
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
} from 'lucide-react';
import type { CanvasActionKind, CanvasImageNodeData } from '../types/canvas';

export const CanvasImageNode: React.FC<NodeProps> = memo(({ id, data, selected }) => {
  const nodeData = data as CanvasImageNodeData;
  const isDark = nodeData.uiTheme === 'dark';
  const activeTool = nodeData.activeInlineTool ?? null;
  const selectedCount = useNodesStore((s) => s.nodes.filter((n) => n.selected).length);
  const showSingleToolbar = Boolean(selected && selectedCount === 1);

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
        isVisible={Boolean(selected && !nodeData.locked)}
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
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`flex flex-wrap items-center gap-1 px-2 py-1.5 rounded-xl backdrop-blur border text-[11px] ${toolbarBg}`}
        >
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

      {/* Image Frame */}
      <div
        onDoubleClick={() => trigger('ps')}
        title="单击选中弹出悬浮工具栏，双击直接进入 PS 精修"
        className={`w-full h-full rounded-lg overflow-hidden bg-checkerboard transition-shadow ${
          selected
            ? 'ring-2 ring-[#5f56da] shadow-[0_14px_38px_-14px_rgba(95,86,218,0.45)]'
            : isDark
              ? 'ring-1 ring-[#31364f] shadow-[0_10px_28px_-12px_rgba(0,0,0,0.55)] group-hover:ring-[#7a73f0]'
              : 'ring-1 ring-[#dcdeeb] shadow-[0_8px_24px_-12px_rgba(24,24,42,0.22)] group-hover:ring-[#9e98f6]'
        }`}
      >
        <img
          src={nodeData.url}
          alt={nodeData.title}
          draggable={false}
          className="w-full h-full object-contain pointer-events-none"
        />
      </div>

      {/* Bottom Dimension Pill */}
      {selected && (
        <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#5f56da] text-white text-[10px] font-mono whitespace-nowrap shadow-sm pointer-events-none">
          {nodeData.naturalWidth} × {nodeData.naturalHeight}
        </div>
      )}

      {/* Subtle connection handles for derivation edges */}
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
