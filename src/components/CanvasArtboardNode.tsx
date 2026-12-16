import React, { memo, useState } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import { Frame, Lock } from 'lucide-react';
import type { CanvasArtboardNodeData } from '../types/canvas';

export const CanvasArtboardNode: React.FC<NodeProps> = memo(
  ({ id, data, selected, width, height }) => {
    const ab = data as CanvasArtboardNodeData;
    const isDark = ab.uiTheme === 'dark';

    const [editingTitle, setEditingTitle] = useState(false);
    const [titleDraft, setTitleDraft] = useState(ab.title);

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
