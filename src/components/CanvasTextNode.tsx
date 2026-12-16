import React, { memo, useState } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { CanvasTextNodeData } from '../types/canvas';

export const CanvasTextNode: React.FC<NodeProps> = memo(({ id, data, selected }) => {
  const txt = data as CanvasTextNodeData;
  const [editing, setEditing] = useState(false);

  return (
    <div className="relative w-full h-full group select-none">
      <NodeResizer
        isVisible={Boolean(selected && !txt.locked && !editing)}
        minWidth={80}
        minHeight={36}
        lineClassName="!border-[#5f56da]"
        handleClassName="!w-2.5 !h-2.5 !bg-white !border-2 !border-[#5f56da] !rounded-sm"
      />

      <div
        onDoubleClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
        title="双击直接编辑文字"
        style={{
          backgroundColor: txt.backgroundColor === 'transparent' ? 'transparent' : txt.backgroundColor,
          color: txt.color,
          fontSize: `${txt.fontSize}px`,
          fontWeight: txt.fontWeight,
          textAlign: txt.align,
        }}
        className={`w-full h-full rounded-lg p-2 leading-snug break-words whitespace-pre-wrap ${
          selected ? 'ring-1 ring-[#5f56da]' : 'group-hover:ring-1 group-hover:ring-[#9e98f6]/60'
        }`}
      >
        {editing ? (
          <textarea
            autoFocus
            value={txt.text}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) =>
              txt.onChange?.(id, { text: e.target.value, title: e.target.value.slice(0, 14) || '文字' })
            }
            onBlur={() => setEditing(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
                setEditing(false);
              }
            }}
            style={{
              fontSize: `${txt.fontSize}px`,
              fontWeight: txt.fontWeight,
              color: txt.color,
              textAlign: txt.align,
            }}
            className="nodrag nopan w-full h-full bg-transparent outline-none resize-none leading-snug"
          />
        ) : (
          txt.text || '双击输入文字'
        )}
      </div>
    </div>
  );
});

CanvasTextNode.displayName = 'CanvasTextNode';
