import React, { memo, useState } from 'react';
import { type NodeProps } from '@xyflow/react';
import type { CanvasTextNodeData } from '../types/canvas';
import { FigmaNodeResizer } from './FigmaNodeResizer';

export const CanvasTextNode: React.FC<NodeProps> = memo(({ id, data, selected }) => {
  const txt = data as CanvasTextNodeData;
  const [editing, setEditing] = useState(false);
  React.useEffect(()=>{
    if(!selected)setEditing(false);
  },[selected]);

  return (
    <div className="relative w-full h-full group select-none">
      <FigmaNodeResizer
        nodeId={id}
        isVisible={Boolean(selected && !txt.locked && !editing)}
        minWidth={80}
        minHeight={36}
      />

      <div
        onDoubleClick={(e) => {
          e.stopPropagation();
          if(!txt.locked)setEditing(true);
        }}
        title="双击直接编辑文字"
        style={{
          backgroundColor: txt.backgroundColor === 'transparent' ? 'transparent' : txt.backgroundColor,
          color: txt.color,
          fontFamily:txt.fontFamily||undefined,
          letterSpacing:txt.letterSpacing??0,
          lineHeight:(txt.lineHeight??135)/100,
          overflow:'hidden',
          wordBreak:'break-all',
          fontSize: `${txt.fontSize}px`,
          fontWeight: txt.fontWeight,
          textAlign: txt.align,
        }}
        className={`w-full h-full rounded-lg p-2 leading-snug break-words whitespace-pre-wrap ${
          selected ? 'ring-1 ring-[#0d99ff]' : 'group-hover:ring-1 group-hover:ring-[#0d99ff]/60'
        }`}
      >
        {editing ? (
          <textarea
            autoFocus onFocus={e=>e.currentTarget.select()}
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
              fontFamily:'inherit',letterSpacing:'inherit',lineHeight:'inherit',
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
