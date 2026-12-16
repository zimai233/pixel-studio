import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useReactFlow, useViewport } from '@xyflow/react';
import { computeFigmaResize, type BoxRect, type ResizeHandle } from '../utils/figmaModifiers';

export interface FigmaNodeResizerProps {
  nodeId: string;
  isVisible: boolean;
  minWidth?: number;
  minHeight?: number;
}

interface ResizeSession {
  handle: ResizeHandle;
  startClientX: number;
  startClientY: number;
  lastClientX: number;
  lastClientY: number;
  startBox: BoxRect;
  shiftKey: boolean;
  altKey: boolean;
}

const CORNER_HANDLES: Array<{ handle: ResizeHandle; cls: string; cursor: string }> = [
  { handle: 'nw', cls: '-top-1 -left-1', cursor: 'nwse-resize' },
  { handle: 'ne', cls: '-top-1 -right-1', cursor: 'nesw-resize' },
  { handle: 'sw', cls: '-bottom-1 -left-1', cursor: 'nesw-resize' },
  { handle: 'se', cls: '-bottom-1 -right-1', cursor: 'nwse-resize' },
];

const EDGE_HANDLES: Array<{ handle: ResizeHandle; cls: string; cursor: string }> = [
  { handle: 'n', cls: '-top-1 left-2 right-2 h-2', cursor: 'ns-resize' },
  { handle: 's', cls: '-bottom-1 left-2 right-2 h-2', cursor: 'ns-resize' },
  { handle: 'w', cls: 'top-2 bottom-2 -left-1 w-2', cursor: 'ew-resize' },
  { handle: 'e', cls: 'top-2 bottom-2 -right-1 w-2', cursor: 'ew-resize' },
];

/**
 * Figma-compatible node resizer supporting live modifier keys mid-drag:
 * - Default: free edge/corner resize
 * - Hold `Shift`: constrain aspect ratio (proportional scaling)
 * - Hold `Alt`: resize symmetrically from center
 * - Hold `Shift + Alt`: proportional resize from center
 */
export const FigmaNodeResizer: React.FC<FigmaNodeResizerProps> = memo(
  ({ nodeId, isVisible, minWidth = 24, minHeight = 24 }) => {
    const { getNode, getZoom, setNodes } = useReactFlow();
    const { zoom } = useViewport();
    const sessionRef = useRef<ResizeSession | null>(null);
    const [active, setActive] = useState(false);

    const applyResize = useCallback(
      (clientX: number, clientY: number, shiftKey: boolean, altKey: boolean) => {
        const s = sessionRef.current;
        if (!s) return;
        const z = Math.max(0.05, getZoom());
        const dx = (clientX - s.startClientX) / z;
        const dy = (clientY - s.startClientY) / z;

        const next = computeFigmaResize(
          s.startBox,
          s.handle,
          { dx, dy },
          {
            minWidth,
            minHeight,
            keepAspectRatio: shiftKey,
            fromCenter: altKey,
          }
        );

        setNodes((prev) =>
          prev.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  position: { x: Math.round(next.x), y: Math.round(next.y) },
                  style: {
                    ...n.style,
                    width: Math.round(next.width),
                    height: Math.round(next.height),
                  },
                }
              : n
          )
        );
      },
      [getZoom, minHeight, minWidth, nodeId, setNodes]
    );

    useEffect(() => {
      if (!active) return;

      const onPointerMove = (e: PointerEvent) => {
        const s = sessionRef.current;
        if (!s) return;
        s.lastClientX = e.clientX;
        s.lastClientY = e.clientY;
        s.shiftKey = e.shiftKey;
        s.altKey = e.altKey;
        applyResize(e.clientX, e.clientY, e.shiftKey, e.altKey);
      };

      const onModifierChange = (e: KeyboardEvent) => {
        const s = sessionRef.current;
        if (!s) return;
        if (e.key === 'Alt') e.preventDefault();
        if (e.shiftKey !== s.shiftKey || e.altKey !== s.altKey) {
          s.shiftKey = e.shiftKey;
          s.altKey = e.altKey;
          applyResize(s.lastClientX, s.lastClientY, s.shiftKey, s.altKey);
        }
      };

      const endSession = () => {
        sessionRef.current = null;
        setActive(false);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', endSession);
      window.addEventListener('pointercancel', endSession);
      window.addEventListener('keydown', onModifierChange);
      window.addEventListener('keyup', onModifierChange);
      return () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', endSession);
        window.removeEventListener('pointercancel', endSession);
        window.removeEventListener('keydown', onModifierChange);
        window.removeEventListener('keyup', onModifierChange);
      };
    }, [active, applyResize]);

    if (!isVisible) return null;

    const invScale = Math.max(1, 1 / Math.max(0.2, zoom));

    const startDrag = (handle: ResizeHandle) => (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      const node = getNode(nodeId);
      if (!node) return;
      const w = Number(node.style?.width ?? node.measured?.width ?? node.width ?? 200) || 200;
      const h = Number(node.style?.height ?? node.measured?.height ?? node.height ?? 150) || 150;

      sessionRef.current = {
        handle,
        startClientX: e.clientX,
        startClientY: e.clientY,
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        startBox: { x: node.position.x, y: node.position.y, width: w, height: h },
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
      setActive(true);
    };

    return (
      <div className="nodrag nopan pointer-events-none absolute inset-0 z-20">
        <div
          className="absolute inset-0 border border-[#0d99ff] pointer-events-none"
          style={{ borderWidth: `${invScale}px` }}
        />

        {EDGE_HANDLES.map((item) => (
          <div
            key={item.handle}
            onPointerDown={startDrag(item.handle)}
            style={{ cursor: item.cursor }}
            className={`nodrag nopan pointer-events-auto absolute ${item.cls}`}
          />
        ))}

        {CORNER_HANDLES.map((item) => (
          <div
            key={item.handle}
            onPointerDown={startDrag(item.handle)}
            style={{
              cursor: item.cursor,
              transform: `scale(${invScale})`,
            }}
            className={`nodrag nopan pointer-events-auto absolute ${item.cls} w-2.5 h-2.5 bg-white border-[1.5px] border-[#0d99ff] rounded-[2px] shadow-xs`}
          />
        ))}
      </div>
    );
  }
);

FigmaNodeResizer.displayName = 'FigmaNodeResizer';
