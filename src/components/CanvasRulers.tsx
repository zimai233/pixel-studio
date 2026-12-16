import React, { memo } from 'react';
import { useViewport } from '@xyflow/react';
import type { CanvasUiTheme } from '../utils/canvasTheme';

export interface CanvasRulersProps {
  uiTheme: CanvasUiTheme;
}

function pickTickStep(zoom: number): number {
  const targetPx = 80;
  const raw = targetPx / Math.max(0.1, zoom);
  const candidates = [10, 20, 50, 100, 200, 500, 1000, 2000];
  for (const step of candidates) {
    if (step >= raw) return step;
  }
  return 2000;
}

/**
 * Lightweight Figma-style top & left coordinate rulers tracking React Flow's viewport.
 */
export const CanvasRulers: React.FC<CanvasRulersProps> = memo(({ uiTheme }) => {
  const { x, y, zoom } = useViewport();
  const isDark = uiTheme === 'dark';

  const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const h = typeof window !== 'undefined' ? window.innerHeight : 900;
  const step = pickTickStep(zoom);

  const flowMinX = Math.floor(-x / zoom / step) * step;
  const flowMaxX = Math.ceil((w - x) / zoom / step) * step;
  const xTicks: number[] = [];
  for (let val = flowMinX; val <= flowMaxX; val += step) {
    xTicks.push(val);
  }

  const flowMinY = Math.floor(-y / zoom / step) * step;
  const flowMaxY = Math.ceil((h - y) / zoom / step) * step;
  const yTicks: number[] = [];
  for (let val = flowMinY; val <= flowMaxY; val += step) {
    yTicks.push(val);
  }

  const barCls = isDark
    ? 'bg-[#2c2c2c]/90 border-[#3e3e3e] text-[#8c8c8c]'
    : 'bg-[#ffffff]/90 border-[#e6e6e6] text-[#6e6e6e]';

  return (
    <div className="pointer-events-none absolute inset-0 z-[12] select-none overflow-hidden font-mono text-[9px]">
      {/* Top Ruler */}
      <div className={`absolute top-0 left-4 right-0 h-4 border-b backdrop-blur-sm ${barCls}`}>
        {xTicks.map((val) => {
          const sx = val * zoom + x - 16;
          if (sx < -20 || sx > w) return null;
          return (
            <div
              key={`rx-${val}`}
              style={{ transform: `translateX(${Math.round(sx)}px)` }}
              className="absolute top-0 bottom-0 left-0 flex flex-col justify-between"
            >
              <span className="pl-1 leading-none pt-0.5">{val}</span>
              <span className={`w-px h-1.5 ${isDark ? 'bg-[#525252]' : 'bg-[#cccccc]'}`} />
            </div>
          );
        })}
      </div>

      {/* Left Ruler */}
      <div className={`absolute top-4 left-0 bottom-0 w-4 border-r backdrop-blur-sm ${barCls}`}>
        {yTicks.map((val) => {
          const sy = val * zoom + y - 16;
          if (sy < -20 || sy > h) return null;
          return (
            <div
              key={`ry-${val}`}
              style={{ transform: `translateY(${Math.round(sy)}px)` }}
              className="absolute left-0 right-0 top-0 flex items-start justify-between"
            >
              <span
                className="leading-none pl-0.5 origin-top-left"
                style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
              >
                {val}
              </span>
              <span className={`h-px w-1.5 ${isDark ? 'bg-[#525252]' : 'bg-[#cccccc]'}`} />
            </div>
          );
        })}
      </div>

      {/* Top-left corner junction */}
      <div className={`absolute top-0 left-0 w-4 h-4 border-r border-b ${barCls}`} />
    </div>
  );
});

CanvasRulers.displayName = 'CanvasRulers';
