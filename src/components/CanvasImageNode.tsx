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
  const selectedCount = useNodesStore((s) => s.nodes.filter((n) => n.selected).length);
  const showSingleToolbar = Boolean(selected && selectedCount === 1);

  const trigger = (action: CanvasActionKind) => {
    nodeData.onAction?.(id, action);
  };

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
          className="flex flex-wrap items-center gap-1 px-2 py-1.5 rounded-xl bg-[#ffffff]/96 backdrop-blur border border-[#dcdde9] shadow-[0_12px_34px_-10px_rgba(32,33,50,0.28)] text-[11px] text-[#202132]"
        >
          <button
            type="button"
            onClick={() => trigger('matting')}
            className="px-2 py-1 rounded-lg hover:bg-[#eeedff] hover:text-[#554cca] font-medium flex items-center gap-1 transition"
          >
            <Scissors className="w-3.5 h-3.5 text-[#5952ce]" />
            抠图
          </button>
          <button
            type="button"
            onClick={() => trigger('ps')}
            className="px-2 py-1 rounded-lg bg-[#eeedff] text-[#554cca] hover:bg-[#e1dfff] font-semibold flex items-center gap-1 transition"
          >
            <Palette className="w-3.5 h-3.5" />
            PS 精修
          </button>
          <button
            type="button"
            onClick={() => trigger('restore')}
            className="px-2 py-1 rounded-lg hover:bg-[#eeedff] hover:text-[#554cca] font-medium flex items-center gap-1 transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#5952ce]" />
            高清修复
          </button>
          <button
            type="button"
            onClick={() => trigger('mockup')}
            className="px-2 py-1 rounded-lg hover:bg-[#eeedff] hover:text-[#554cca] font-medium flex items-center gap-1 transition"
          >
            <Smartphone className="w-3.5 h-3.5 text-[#5952ce]" />
            3D 样机
          </button>
          <button
            type="button"
            onClick={() => trigger('compress')}
            className="px-2 py-1 rounded-lg hover:bg-[#eeedff] hover:text-[#554cca] font-medium flex items-center gap-1 transition"
          >
            <FileDown className="w-3.5 h-3.5 text-[#5952ce]" />
            压缩
          </button>
          <button
            type="button"
            onClick={() => trigger('quick')}
            className="px-2 py-1 rounded-lg hover:bg-[#eeedff] hover:text-[#554cca] font-medium flex items-center gap-1 transition"
          >
            <Wrench className="w-3.5 h-3.5 text-[#5952ce]" />
            快捷工具
          </button>
          <button
            type="button"
            onClick={() => trigger('ai-img2img')}
            className="px-2 py-1 rounded-lg bg-gradient-to-r from-[#6e67f5] to-[#8a5cf6] text-white font-medium flex items-center gap-1 shadow-sm hover:brightness-105 transition"
          >
            <Wand2 className="w-3.5 h-3.5" />
            AI 衍生
          </button>

          <span className="h-4 w-px bg-[#e2e3ec] mx-0.5" />

          <button
            type="button"
            title="复制副本 (Ctrl+D)"
            onClick={() => trigger('duplicate')}
            className="p-1.5 rounded-lg hover:bg-[#f3f4fa] text-[#585c74] transition"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="下载原图"
            onClick={() => trigger('download')}
            className="p-1.5 rounded-lg hover:bg-[#f3f4fa] text-[#585c74] transition"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title={nodeData.locked ? '解锁位置/大小' : '锁定位置/大小'}
            onClick={() => trigger('toggle-lock')}
            className="p-1.5 rounded-lg hover:bg-[#f3f4fa] text-[#585c74] transition"
          >
            {nodeData.locked ? (
              <Lock className="w-3.5 h-3.5 text-amber-600" />
            ) : (
              <Unlock className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            title="删除图片 (Del)"
            onClick={() => trigger('delete')}
            className="p-1.5 rounded-lg hover:bg-rose-50 text-[#585c74] hover:text-rose-600 transition"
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
              selected ? 'text-[#554cca]' : 'text-[#676b82] group-hover:text-[#202132]'
            }`}
          >
            {nodeData.title}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-[#eeedff] text-[#554cca] text-[9px] font-medium shrink-0">
            {nodeData.sourceTag}
          </span>
        </div>
        {nodeData.locked && (
          <Lock className="w-3 h-3 text-amber-600 shrink-0" />
        )}
      </div>

      {/* Image Frame */}
      <div
        onDoubleClick={() => trigger('ps')}
        title="单击选中弹出工具，双击直接进入 PS 精修"
        className={`w-full h-full rounded-lg overflow-hidden bg-checkerboard transition-shadow ${
          selected
            ? 'ring-2 ring-[#5f56da] shadow-[0_14px_38px_-14px_rgba(95,86,218,0.45)]'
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
