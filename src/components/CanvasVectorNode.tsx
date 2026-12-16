import React, { memo } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { CanvasVectorNodeData } from '../types/canvas';
import { buildSmoothSvgPath } from '../utils/vectorPath';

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
      <NodeResizer
        isVisible={Boolean(selected && !vec.locked)}
        minWidth={24}
        minHeight={24}
        lineClassName="!border-[#0d99ff]"
        handleClassName="!w-2.5 !h-2.5 !bg-white !border-2 !border-[#0d99ff] !rounded-sm"
      />

      <div
        style={{ opacity: vec.opacity ?? 1 }}
        className={`w-full h-full ${selected ? 'ring-1 ring-[#0d99ff]/80 rounded-sm' : ''}`}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full overflow-visible">
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill={vec.stroke || '#0d99ff'} />
            </marker>
          </defs>

          {vec.shape === 'rect' && (
            <rect
              x="1"
              y="1"
              width="98"
              height="98"
              rx={vec.cornerRadius ? Math.min(25, vec.cornerRadius) : 0}
              fill={vec.fill || 'transparent'}
              stroke={vec.stroke || '#0d99ff'}
              strokeWidth={vec.strokeWidth ?? 3}
              vectorEffect="non-scaling-stroke"
            />
          )}

          {vec.shape === 'ellipse' && (
            <ellipse
              cx="50"
              cy="50"
              rx="49"
              ry="49"
              fill={vec.fill || 'transparent'}
              stroke={vec.stroke || '#0d99ff'}
              strokeWidth={vec.strokeWidth ?? 3}
              vectorEffect="non-scaling-stroke"
            />
          )}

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
        </svg>
      </div>
    </div>
  );
});

CanvasVectorNode.displayName = 'CanvasVectorNode';
