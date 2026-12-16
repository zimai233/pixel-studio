import React, { memo, useState } from 'react';
import {
  NodeResizer,
  NodeToolbar,
  Position,
  useNodesStore,
  type NodeProps,
} from '@xyflow/react';
import {
  Copy,
  Download,
  Frame,
  ImagePlus,
  Lock,
  Smartphone,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { ArtboardActionKind, CanvasArtboardNodeData } from '../types/canvas';

const ARTBOARD_FILL_SWATCHES = ['#ffffff', '#f6f2eb', '#eeedff', '#14151f', 'transparent'];

export const CanvasArtboardNode: React.FC<NodeProps> = memo(
  ({ id, data, selected, width, height }) => {
    const ab = data as CanvasArtboardNodeData;
    const isDark = ab.uiTheme === 'dark';
    const selectedCount = useNodesStore((s) => s.nodes.filter((n) => n.selected).length);
    const showToolbar = Boolean(selected && selectedCount === 1);

    const [editingTitle, setEditingTitle] = useState(false);
    const [titleDraft, setTitleDraft] = useState(ab.title);

    const trigger = (action: ArtboardActionKind) => {
      ab.onAction?.(id, action);
    };

    const toolbarBg = isDark
      ? 'bg-[#1c1e2d]/96 border-[#343952] text-[#eceeff] shadow-[0_14px_38px_-10px_rgba(0,0,0,0.65)]'
      : 'bg-[#ffffff]/96 border-[#dcdde9] text-[#202132] shadow-[0_12px_34px_-10px_rgba(32,33,50,0.28)]';

    const pillCls = (isActive: boolean) =>
      isActive
        ? 'px-2 py-1 rounded-lg bg-[#635bdf] text-white font-semibold transition'
        : isDark
          ? 'px-2 py-1 rounded-lg hover:bg-[#2a2e45] text-[#e2e4fb] transition'
          : 'px-2 py-1 rounded-lg hover:bg-[#eeedff] hover:text-[#554cca] transition';

    const w = Math.round(Number(width) || 800);
    const h = Math.round(Number(height) || 600);

    return (
      <div className="relative w-full h-full group select-none">
        <NodeResizer
          isVisible={Boolean(selected && !ab.locked)}
          minWidth={160}
          minHeight={120}
          lineClassName="!border-[#5f56da]"
          handleClassName="!w-2.5 !h-2.5 !bg-white !border-2 !border-[#5f56da] !rounded-sm"
        />

        <NodeToolbar
          isVisible={showToolbar}
          position={Position.Top}
          offset={14}
          className="nodrag nopan"
        >
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl backdrop-blur border text-[11px] ${toolbarBg}`}
          >
            <span className="font-semibold text-[#6c65f2] flex items-center gap-1">
              <Frame className="w-3.5 h-3.5" />
              画板
            </span>

            {/* Background Swatches */}
            <div className="flex items-center gap-1">
              {ARTBOARD_FILL_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  title={hex === 'transparent' ? '透明画板' : hex}
                  onClick={() => ab.onChange?.(id, { backgroundColor: hex })}
                  className={`w-4 h-4 rounded-full border ${
                    ab.backgroundColor === hex
                      ? 'ring-2 ring-[#5f56da] border-white'
                      : 'border-black/20'
                  }`}
                  style={{
                    background:
                      hex === 'transparent'
                        ? 'repeating-conic-gradient(#d8dae6 0 25%, #fff 0 50%) 50% / 8px 8px'
                        : hex,
                  }}
                />
              ))}
              <input
                type="color"
                aria-label="自定义画板颜色"
                value={ab.backgroundColor === 'transparent' ? '#ffffff' : ab.backgroundColor}
                onChange={(e) => ab.onChange?.(id, { backgroundColor: e.target.value })}
                className="w-5 h-5 rounded border border-black/15 cursor-pointer p-0 bg-transparent"
              />
            </div>

            <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />

            {/* Corner Radius */}
            <div className="flex items-center gap-0.5">
              {[0, 12, 24].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => ab.onChange?.(id, { cornerRadius: r })}
                  className={pillCls((ab.cornerRadius ?? 0) === r)}
                  title={`圆角 ${r}px`}
                >
                  R{r}
                </button>
              ))}
            </div>

            <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />

            <button
              type="button"
              onClick={() => trigger('export-png')}
              className="px-2 py-1 rounded-lg bg-[#635bdf] text-white font-semibold flex items-center gap-1 hover:brightness-105"
            >
              <Download className="w-3.5 h-3.5" />
              导出画板
            </button>
            <button
              type="button"
              onClick={() => trigger('flatten-to-canvas')}
              className={pillCls(false)}
              title="将画板内所有元素合成为一张图片放到画布上"
            >
              <ImagePlus className="w-3.5 h-3.5 inline mr-1 text-[#6c65f2]" />
              合成图片
            </button>
            <button
              type="button"
              onClick={() => trigger('send-to-mockup')}
              className={pillCls(false)}
              title="把画板内容一键套入 3D 样机"
            >
              <Smartphone className="w-3.5 h-3.5 inline mr-1 text-[#6c65f2]" />
              3D 样机
            </button>

            <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />

            <button
              type="button"
              title="复制画板"
              onClick={() => trigger('duplicate')}
              className={pillCls(false)}
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title={ab.locked ? '解锁' : '锁定'}
              onClick={() => trigger('toggle-lock')}
              className={pillCls(false)}
            >
              {ab.locked ? <Lock className="w-3.5 h-3.5 text-amber-500" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              title="删除画板"
              onClick={() => trigger('delete')}
              className="p-1 rounded-lg hover:bg-rose-500/15 hover:text-rose-500"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </NodeToolbar>

        {/* Top-left Figma Frame Title */}
        <div className="absolute -top-6 left-0 flex items-center gap-1.5">
          {editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                setEditingTitle(false);
                if (titleDraft.trim()) ab.onChange?.(id, { title: titleDraft.trim() });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setEditingTitle(false);
                  if (titleDraft.trim()) ab.onChange?.(id, { title: titleDraft.trim() });
                } else if (e.key === 'Escape') {
                  setEditingTitle(false);
                  setTitleDraft(ab.title);
                }
              }}
              className="nodrag nopan px-1.5 py-0.5 rounded bg-white text-[#202132] border border-[#5f56da] text-[11px] font-medium outline-none"
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                setTitleDraft(ab.title);
                setEditingTitle(true);
              }}
              title="双击重命名画板"
              className={`text-[11px] font-medium flex items-center gap-1 cursor-text ${
                selected
                  ? 'text-[#6c65f2]'
                  : isDark
                    ? 'text-[#9ea4c2]'
                    : 'text-[#676b82]'
              }`}
            >
              <Frame className="w-3 h-3" />
              {ab.title}
            </span>
          )}
          {ab.locked && <Lock className="w-3 h-3 text-amber-500" />}
        </div>

        {/* Artboard Body */}
        <div
          style={{
            backgroundColor: ab.backgroundColor === 'transparent' ? 'transparent' : ab.backgroundColor,
            borderRadius: `${ab.cornerRadius ?? 0}px`,
          }}
          className={`w-full h-full transition-shadow ${
            selected
              ? 'ring-2 ring-[#5f56da]'
              : ab.backgroundColor === 'transparent'
                ? 'border border-dashed border-[#8d92b0]'
                : isDark
                  ? 'ring-1 ring-[#363b56] shadow-[0_12px_36px_-14px_rgba(0,0,0,0.6)]'
                  : 'ring-1 ring-[#dcdeeb] shadow-[0_10px_30px_-14px_rgba(24,24,42,0.14)]'
          }`}
        />

        {selected && (
          <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#5f56da] text-white text-[10px] font-mono whitespace-nowrap shadow-sm pointer-events-none">
            {w} × {h}
          </div>
        )}
      </div>
    );
  }
);

CanvasArtboardNode.displayName = 'CanvasArtboardNode';
