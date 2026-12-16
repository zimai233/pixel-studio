import React, { useEffect, useRef, useState } from 'react';
import type { CanvasUiTheme } from '../../utils/canvasTheme';

export interface FigmaNumberInputProps {
  icon: React.ReactNode;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  sensitivity?: number;
  suffix?: string;
  uiTheme?: CanvasUiTheme;
  ariaLabel?: string;
  title?: string;
  className?: string;
}

function clampAndRound(raw: number, min?: number, max?: number, step = 1): number {
  let next = raw;
  if (step >= 1) {
    next = Math.round(next / step) * step;
  } else {
    const decimals = String(step).split('.')[1]?.length ?? 2;
    next = Number((Math.round(next / step) * step).toFixed(decimals));
  }
  if (min !== undefined) next = Math.max(min, next);
  if (max !== undefined) next = Math.min(max, next);
  return next;
}

export const FigmaNumberInput: React.FC<FigmaNumberInputProps> = ({
  icon,
  value,
  onChange,
  min,
  max,
  step = 1,
  sensitivity = 2,
  suffix,
  uiTheme = 'light',
  ariaLabel,
  title,
  className = '',
}) => {
  const isDark = uiTheme === 'dark';
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const scrubRef = useRef<{ startX: number; startVal: number } | null>(null);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  useEffect(() => {
    return () => {
      if (scrubRef.current) {
        document.body.style.cursor = '';
      }
    };
  }, []);

  const commit = (rawStr: string) => {
    const parsed = parseFloat(rawStr);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const next = clampAndRound(parsed, min, max, step);
    onChange(next);
    setDraft(String(next));
  };

  const pillCls = isDark
    ? 'bg-[#383838] border-[#444444] text-[#ffffff]'
    : 'bg-[#f5f5f5] border-[#e6e6e6] text-[#1e1e1e]';
  const mutedCls = isDark ? 'text-[#9a9a9a]' : 'text-[#737373]';

  return (
    <div
      title={title}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={`h-7 rounded-lg border flex items-center pl-2 pr-1.5 gap-1.5 transition focus-within:border-[#0d99ff] ${pillCls} ${className}`}
    >
      <span
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          (e.currentTarget as HTMLSpanElement).setPointerCapture(e.pointerId);
          scrubRef.current = { startX: e.clientX, startVal: value };
          document.body.style.cursor = 'ew-resize';
        }}
        onPointerMove={(e) => {
          if (!scrubRef.current || e.buttons !== 1) return;
          const dx = e.clientX - scrubRef.current.startX;
          const mult = e.shiftKey ? 10 : 1;
          const delta = Math.round(dx / sensitivity) * step * mult;
          const next = clampAndRound(scrubRef.current.startVal + delta, min, max, step);
          onChange(next);
          setDraft(String(next));
        }}
        onPointerUp={(e) => {
          if (scrubRef.current) {
            scrubRef.current = null;
            document.body.style.cursor = '';
            try {
              (e.currentTarget as HTMLSpanElement).releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }
        }}
        onPointerCancel={() => {
          scrubRef.current = null;
          document.body.style.cursor = '';
        }}
        className={`cursor-ew-resize select-none shrink-0 flex items-center justify-center text-[10px] font-mono ${mutedCls} hover:text-[#0d99ff] transition-colors`}
      >
        {icon}
      </span>

      <input
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit(draft);
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            setDraft(String(value));
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const mult = e.shiftKey ? 10 : 1;
            const dir = e.key === 'ArrowUp' ? 1 : -1;
            const next = clampAndRound(value + dir * step * mult, min, max, step);
            onChange(next);
            setDraft(String(next));
          }
        }}
        className="!bg-transparent !border-0 flex-1 min-w-0 font-mono text-[11px] tabular-nums outline-none p-0 leading-none"
      />

      {suffix && (
        <span className={`text-[10px] select-none shrink-0 ${mutedCls}`}>{suffix}</span>
      )}
    </div>
  );
};
