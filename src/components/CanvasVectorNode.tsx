import React, { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import type { CanvasVectorNodeData } from '../types/canvas';
import { buildSmoothSvgPath } from '../utils/vectorPath';
import { FigmaNodeResizer } from './FigmaNodeResizer';

export const CanvasVectorNode: React.FC<NodeProps> = memo(({ id, data, selected }) => {
  const vec = data as CanvasVectorNodeData;

  const isLineLike = vec.shape === 'arrow' || vec.shape === 'line';
  const pts =
    vec.points && vec.points.length >= 2
      ? vec.points
      : [
          { x: 4, y: 50 },
          { x: 96, y: 50 },
        ];
  const start = pts[0];
  const end = pts[pts.length - 1];
  const markerId = `arrow-${id}`;

  const pathD =
    vec.shape === 'freehand' && vec.points && vec.points.length >= 2
      ? buildSmoothSvgPath(vec.points)
      : '';

  return (
    <div className="relative w-full h-full group select-none">
      <FigmaNodeResizer
        nodeId={id}
        isVisible={Boolean(selected && !vec.locked)}
        minWidth={24}
        minHeight={24}
      />

      <div
        style={{ opacity: vec.opacity ?? 1 }}
        className={`w-full h-full ${selected ? 'ring-1 ring-[#0d99ff]/80 rounded-sm' : ''}`}
      >
        {(vec.shape==='rect'||vec.shape==='ellipse')?<div className="w-full h-full" style={{
          background:vec.fill, borderRadius:vec.shape==='ellipse'?'50%':vec.cornerRadius,
          boxShadow:vec.strokeWidth?'inset 0 0 0 '+vec.strokeWidth+'px '+vec.stroke:undefined
        }}/>:<svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full overflow-visible">
          <defs>
            <marker id={markerId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill={vec.stroke || '#0d99ff'} />
            </marker>
          </defs>
          {isLineLike && (
            <line
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke={vec.stroke || '#0d99ff'}
              strokeWidth={vec.strokeWidth ?? 3}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              markerEnd={vec.arrowEnd !== false && vec.shape === 'arrow' ? `url(#${markerId})` : undefined}
            />
          )}

          {vec.shape === 'freehand' && pathD && (
            <path
              d={pathD}
              fill="none"
              stroke={vec.stroke || '#0d99ff'}
              strokeWidth={vec.strokeWidth ?? 4}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>}
      </div>
    </div>
  );
});

CanvasVectorNode.displayName = 'CanvasVectorNode';
