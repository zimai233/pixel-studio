import React, { memo } from 'react';
import {
  NodeResizer,
  NodeToolbar,
  Position,
  useNodesStore,
  type NodeProps,
} from '@xyflow/react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  Lock,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { CanvasVectorNodeData, CommonLayerActionKind } from '../types/canvas';

const COLOR_SWATCHES = ['#5f56da', '#ec4899', '#10b981', '#f59e0b', '#ffffff', '#1e2030'];

export const CanvasVectorNode: React.FC<NodeProps> = memo(({ id, data, selected }) => {
  const vec = data as CanvasVectorNodeData;
  const isDark = vec.uiTheme === 'dark';
  const selectedCount = useNodesStore((s) => s.nodes.filter((n) => n.selected).length);
  const showToolbar = Boolean(selected && selectedCount === 1);

  const trigger = (action: CommonLayerActionKind) => {
    vec.onAction?.(id, action);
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

  const isClosedShape = vec.shape === 'rect' || vec.shape === 'ellipse';
  const isLineLike = vec.shape === 'arrow' || vec.shape === 'line';
  const pts = vec.points && vec.points.length >= 2 ? vec.points : [{ x: 4, y: 50 }, { x: 96, y: 50 }];
  const start = pts[0];
  const end = pts[pts.length - 1];
  const markerId = `arrow-${id}`;

  const pathD =
    vec.shape === 'freehand' && vec.points && vec.points.length >= 2
      ? vec.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
      : '';

  return (
    <div className="relative w-full h-full group select-none">
      <NodeResizer
        isVisible={Boolean(selected && !vec.locked)}
        minWidth={24}
        minHeight={24}
        lineClassName="!border-[#5f56da]"
        handleClassName="!w-2.5 !h-2.5 !bg-white !border-2 !border-[#5f56da] !rounded-sm"
      />

      <NodeToolbar
        isVisible={showToolbar}
        position={Position.Top}
        offset={12}
        className="nodrag nopan"
      >
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl backdrop-blur border text-[11px] ${toolbarBg}`}
        >
          {isClosedShape && (
            <>
              <span className="opacity-70">填充</span>
              <button
                type="button"
                title="透明无填充"
                onClick={() => vec.onChange?.(id, { fill: 'transparent' })}
                className={`w-4 h-4 rounded-full border ${
                  vec.fill === 'transparent' ? 'ring-2 ring-[#5f56da]' : 'border-black/20'
                }`}
                style={{
                  background: 'repeating-conic-gradient(#d8dae6 0 25%, #fff 0 50%) 50% / 8px 8px',
                }}
              />
              {COLOR_SWATCHES.map((hex) => (
                <button
                  key={`fill-${hex}`}
                  type="button"
                  onClick={() => vec.onChange?.(id, { fill: hex })}
                  className={`w-4 h-4 rounded-full border border-black/20 ${
                    vec.fill === hex ? 'ring-2 ring-[#5f56da]' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <input
                type="color"
                aria-label="自定义填充色"
                value={vec.fill === 'transparent' ? '#5f56da' : vec.fill}
                onChange={(e) => vec.onChange?.(id, { fill: e.target.value })}
                className="w-5 h-5 rounded border border-black/15 cursor-pointer p-0 bg-transparent"
              />
              <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />
            </>
          )}

          <span className="opacity-70">描边</span>
          {COLOR_SWATCHES.map((hex) => (
            <button
              key={`stroke-${hex}`}
              type="button"
              onClick={() => vec.onChange?.(id, { stroke: hex })}
              className={`w-4 h-4 rounded-full border border-black/20 ${
                vec.stroke === hex ? 'ring-2 ring-[#5f56da]' : ''
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
          <input
            type="color"
            aria-label="自定义描边色"
            value={vec.stroke === 'transparent' ? '#5f56da' : vec.stroke}
            onChange={(e) => vec.onChange?.(id, { stroke: e.target.value })}
            className="w-5 h-5 rounded border border-black/15 cursor-pointer p-0 bg-transparent"
          />

          <div className="flex items-center gap-0.5">
            {[2, 4, 8].map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => vec.onChange?.(id, { strokeWidth: sw })}
                className={pillCls(vec.strokeWidth === sw)}
              >
                {sw}px
              </button>
            ))}
          </div>

          {vec.shape === 'rect' && (
            <button
              type="button"
              onClick={() => vec.onChange?.(id, { cornerRadius: vec.cornerRadius ? 0 : 12 })}
              className={pillCls(Boolean(vec.cornerRadius))}
            >
              圆角
            </button>
          )}

          {isLineLike && (
            <button
              type="button"
              onClick={() =>
                vec.onChange?.(id, {
                  shape: vec.arrowEnd === false ? 'arrow' : 'line',
                  arrowEnd: vec.arrowEnd === false,
                })
              }
              className={pillCls(vec.arrowEnd !== false)}
            >
              箭头
            </button>
          )}

          <div className="flex items-center gap-1 px-1">
            <span className="opacity-70">透明</span>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.1}
              value={vec.opacity ?? 1}
              onChange={(e) => vec.onChange?.(id, { opacity: Number(e.target.value) })}
              className="w-14"
            />
          </div>

          <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />

          <button type="button" title="置顶" onClick={() => trigger('bring-front')} className={pillCls(false)}>
            <ArrowUpToLine className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="置底" onClick={() => trigger('send-back')} className={pillCls(false)}>
            <ArrowDownToLine className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="复制" onClick={() => trigger('duplicate')} className={pillCls(false)}>
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button type="button" title={vec.locked ? '解锁' : '锁定'} onClick={() => trigger('toggle-lock')} className={pillCls(false)}>
            {vec.locked ? <Lock className="w-3.5 h-3.5 text-amber-500" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
          <button type="button" title="删除" onClick={() => trigger('delete')} className="p-1 rounded-lg hover:bg-rose-500/15 hover:text-rose-500">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </NodeToolbar>

      <div
        style={{ opacity: vec.opacity ?? 1 }}
        className={`w-full h-full ${selected ? 'ring-1 ring-[#5f56da]/70 rounded-sm' : ''}`}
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
              <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill={vec.stroke || '#5f56da'} />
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
              stroke={vec.stroke || '#5f56da'}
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
              stroke={vec.stroke || '#5f56da'}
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
              stroke={vec.stroke || '#5f56da'}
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
              stroke={vec.stroke || '#5f56da'}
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
