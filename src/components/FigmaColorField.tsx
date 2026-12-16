import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff, Minus, Pipette, X } from 'lucide-react';
import {
  formatHexDisplay,
  hexToHsv,
  hsvToHex,
  normalizeHex,
  type HsvColor,
} from '../utils/colorConvert';
import type { CanvasUiTheme } from '../utils/canvasTheme';

export interface FigmaColorFieldProps {
  value: string; // '#rrggbb' or 'transparent'
  onChange: (hex: string) => void;
  opacity?: number; // 0-1 optional
  onOpacityChange?: (opacity: number) => void;
  visible?: boolean;
  onToggleVisible?: () => void;
  onRemove?: () => void;
  allowTransparent?: boolean;
  presets?: Array<string | { hex: string; label?: string }>;
  uiTheme?: CanvasUiTheme;
  ariaLabel?: string;
  popoverTitle?: string;
}

const CHECKER_BG =
  'repeating-conic-gradient(#d4d4d4 0 25%, #ffffff 0 50%) 50% / 8px 8px';

const DEFAULT_FALLBACK_HEX = '#0d99ff';

export const FigmaColorField: React.FC<FigmaColorFieldProps> = ({
  value,
  onChange,
  opacity,
  onOpacityChange,
  visible,
  onToggleVisible,
  onRemove,
  allowTransparent = false,
  presets,
  uiTheme = 'light',
  ariaLabel = '选择颜色',
  popoverTitle = 'Custom',
}) => {
  const isDark = uiTheme === 'dark';
  const isTransparent = value.trim().toLowerCase() === 'transparent';
  const solidHex = normalizeHex(value) ?? DEFAULT_FALLBACK_HEX;

  const [open, setOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState(() => formatHexDisplay(value));
  const [opacityDraft, setOpacityDraft] = useState(() =>
    opacity !== undefined ? String(Math.round(opacity * 100)) : '100',
  );
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(solidHex));
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({
    top: 120,
    left: 800,
  });

  const rowRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const svRef = useRef<HTMLDivElement | null>(null);
  const hueRef = useRef<HTMLDivElement | null>(null);
  const alphaRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedHexRef = useRef<string>(solidHex);

  // Sync hexDraft with incoming value
  useEffect(() => {
    setHexDraft(formatHexDisplay(value));
  }, [value]);

  // Sync opacityDraft with incoming opacity
  useEffect(() => {
    if (opacity !== undefined) {
      setOpacityDraft(String(Math.round(opacity * 100)));
    }
  }, [opacity]);

  // Sync HSV only when external value changes to something other than what we just emitted
  // so dragging through pure black/white preserves the current Hue & Saturation.
  useEffect(() => {
    if (isTransparent) return;
    const norm = normalizeHex(value);
    if (!norm) return;
    if (norm !== lastEmittedHexRef.current) {
      lastEmittedHexRef.current = norm;
      setHsv((prev) => {
        const next = hexToHsv(norm, prev);
        // Preserve hue if grayscale
        if (next.s === 0) {
          return { ...next, h: prev.h };
        }
        return next;
      });
    }
  }, [value, isTransparent]);

  const computePopoverPos = useCallback(() => {
    const rect = rowRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 240;
    const estHeight = presets && presets.length > 0 ? 336 : 296;
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.left - width - 12));
    const top = Math.max(12, Math.min(window.innerHeight - estHeight - 12, rect.top - 12));
    setPopoverPos({ top, left });
  }, [presets]);

  useEffect(() => {
    if (!open) return;
    computePopoverPos();
    const onResize = () => computePopoverPos();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (rowRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDownOutside);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDownOutside);
    };
  }, [open, computePopoverPos]);

  const emitHsv = useCallback(
    (nextHsv: HsvColor) => {
      setHsv(nextHsv);
      const nextHex = hsvToHex(nextHsv);
      lastEmittedHexRef.current = nextHex;
      onChange(nextHex);
    },
    [onChange],
  );

  const commitHexDraft = useCallback(
    (raw: string) => {
      const trimmed = raw.trim().toLowerCase();
      if (allowTransparent && (trimmed === 'transparent' || trimmed === 'none')) {
        onChange('transparent');
        setHexDraft('TRANSPARENT');
        return;
      }
      const norm = normalizeHex(raw);
      if (norm) {
        lastEmittedHexRef.current = norm;
        setHsv((prev) => hexToHsv(norm, prev));
        onChange(norm);
        setHexDraft(formatHexDisplay(norm));
      } else {
        setHexDraft(formatHexDisplay(value));
      }
    },
    [allowTransparent, onChange, value],
  );

  const commitOpacityDraft = useCallback(
    (raw: string) => {
      if (opacity === undefined || !onOpacityChange) return;
      const num = parseFloat(raw);
      if (Number.isFinite(num)) {
        const clamped = Math.max(0, Math.min(100, Math.round(num)));
        onOpacityChange(clamped / 100);
        setOpacityDraft(String(clamped));
      } else {
        setOpacityDraft(String(Math.round(opacity * 100)));
      }
    },
    [opacity, onOpacityChange],
  );

  const updateSvFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = svRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * 100;
      const v = (1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))) * 100;
      emitHsv({ h: hsv.h, s: Math.round(s), v: Math.round(v) });
    },
    [emitHsv, hsv.h],
  );

  const updateHueFromPointer = useCallback(
    (clientX: number) => {
      const el = hueRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const h = Math.round(ratio * 359);
      emitHsv({ h, s: hsv.s, v: hsv.v });
    },
    [emitHsv, hsv.s, hsv.v],
  );

  const updateAlphaFromPointer = useCallback(
    (clientX: number) => {
      const el = alphaRef.current;
      if (!el || !onOpacityChange) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onOpacityChange(Math.round(ratio * 100) / 100);
    },
    [onOpacityChange],
  );

  const handleEyeDropper = async () => {
    try {
      const EyeDropperCtor = (
        window as unknown as {
          EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
        }
      ).EyeDropper;
      if (!EyeDropperCtor) return;
      const dropper = new EyeDropperCtor();
      const res = await dropper.open();
      const norm = normalizeHex(res.sRGBHex);
      if (norm) {
        lastEmittedHexRef.current = norm;
        setHsv((prev) => hexToHsv(norm, prev));
        onChange(norm);
      }
    } catch {
      // User cancelled eyedropper
    }
  };

  const pillCls = isDark
    ? 'bg-[#383838] border-[#444444] text-[#ffffff]'
    : 'bg-[#f5f5f5] border-[#e6e6e6] text-[#1e1e1e]';
  const dividerCls = isDark ? 'border-[#4a4a4a]' : 'border-[#e0e0e0]';
  const mutedCls = isDark ? 'text-[#9a9a9a]' : 'text-[#8c8c8c]';
  const iconBtnCls = isDark
    ? 'text-[#b3b3b3] hover:text-white hover:bg-[#383838]'
    : 'text-[#666666] hover:text-[#1e1e1e] hover:bg-[#ebebeb]';

  const hasEyeDropper =
    typeof window !== 'undefined' && 'EyeDropper' in window;

  return (
    <div
      ref={rowRef}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="flex items-center gap-1"
    >
      {/* Figma UI3 28px inline color pill */}
      <div
        className={`flex-1 min-w-0 h-7 rounded-md border flex items-center pl-1.5 pr-1.5 gap-1.5 transition focus-within:border-[#0d99ff] ${pillCls} ${
          visible === false ? 'opacity-50' : ''
        }`}
      >
        <button
          type="button"
          aria-label={ariaLabel}
          onClick={() => setOpen((v) => !v)}
          title="打开取色器"
          className="w-4 h-4 rounded-[3px] shrink-0 relative overflow-hidden border border-black/15 cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0d99ff]"
          style={{
            background: isTransparent ? CHECKER_BG : solidHex,
          }}
        >
          {!isTransparent && opacity !== undefined && opacity < 1 && (
            <span
              className="absolute inset-0"
              style={{
                background: CHECKER_BG,
              }}
            >
              <span
                className="absolute inset-0"
                style={{ backgroundColor: solidHex, opacity }}
              />
            </span>
          )}
        </button>

        <input
          type="text"
          aria-label={`${ariaLabel} Hex`}
          value={hexDraft}
          onChange={(e) => {
            const next = e.target.value;
            setHexDraft(next);
            const norm = normalizeHex(next);
            if (norm && next.replace(/^#/, '').trim().length === 6) {
              lastEmittedHexRef.current = norm;
              setHsv((prev) => hexToHsv(norm, prev));
              onChange(norm);
            }
          }}
          onBlur={() => commitHexDraft(hexDraft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitHexDraft(hexDraft);
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'Escape') {
              setHexDraft(formatHexDisplay(value));
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="!bg-transparent !border-0 flex-1 min-w-0 font-mono text-[11px] uppercase outline-none p-0 leading-none"
        />

        {opacity !== undefined && onOpacityChange && (
          <div className={`flex items-center pl-1.5 border-l h-4 shrink-0 ${dividerCls}`}>
            <input
              type="text"
              aria-label={`${ariaLabel} 不透明度`}
              value={opacityDraft}
              onChange={(e) => setOpacityDraft(e.target.value)}
              onBlur={() => commitOpacityDraft(opacityDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitOpacityDraft(opacityDraft);
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  setOpacityDraft(String(Math.round(opacity * 100)));
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="!bg-transparent !border-0 w-7 text-right font-mono text-[11px] outline-none p-0 leading-none"
            />
            <span className={`text-[10px] ml-0.5 select-none ${mutedCls}`}>%</span>
          </div>
        )}
      </div>

      {onToggleVisible && (
        <button
          type="button"
          onClick={onToggleVisible}
          title={visible === false ? '显示' : '隐藏'}
          className={`w-6 h-7 rounded-md flex items-center justify-center shrink-0 transition ${iconBtnCls}`}
        >
          {visible === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </button>
      )}

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          title="移除"
          className={`w-6 h-7 rounded-md flex items-center justify-center shrink-0 transition ${iconBtnCls}`}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Floating Figma HSV Color Picker Popover */}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            style={{ top: popoverPos.top, left: popoverPos.left, width: 240 }}
            className={`fixed z-[95] rounded-xl border shadow-2xl p-3 space-y-2.5 select-none ${
              isDark
                ? 'bg-[#2c2c2c] border-[#3e3e3e] text-[#ffffff]'
                : 'bg-[#ffffff] border-[#e6e6e6] text-[#1e1e1e]'
            }`}
          >
          {/* Header */}
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold">{popoverTitle}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              title="关闭"
              className={`w-5 h-5 rounded flex items-center justify-center transition ${iconBtnCls}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 2D Saturation / Value area */}
          <div
            ref={svRef}
            onPointerDown={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              updateSvFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return;
              updateSvFromPointer(e.clientX, e.clientY);
            }}
            className="w-full h-[156px] rounded-md relative overflow-hidden cursor-crosshair border border-black/15"
            style={{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }}
          >
            <div
              className="absolute inset-0"
              style={{ background: 'linear-gradient(to right, #ffffff, rgba(255,255,255,0))' }}
            />
            <div
              className="absolute inset-0"
              style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0), #000000)' }}
            />
            <div
              className="w-3 h-3 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)] absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{
                left: `${hsv.s}%`,
                top: `${100 - hsv.v}%`,
                backgroundColor: solidHex,
              }}
            />
          </div>

          {/* Hue slider */}
          <div
            ref={hueRef}
            onPointerDown={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              updateHueFromPointer(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return;
              updateHueFromPointer(e.clientX);
            }}
            className="w-full h-3 rounded-full relative cursor-pointer border border-black/15"
            style={{
              background:
                'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
          >
            <div
              className="w-3.5 h-3.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)] absolute top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{
                left: `${(hsv.h / 360) * 100}%`,
                backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
              }}
            />
          </div>

          {/* Optional Alpha slider */}
          {opacity !== undefined && onOpacityChange && (
            <div
              ref={alphaRef}
              onPointerDown={(e) => {
                e.preventDefault();
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                updateAlphaFromPointer(e.clientX);
              }}
              onPointerMove={(e) => {
                if (e.buttons !== 1) return;
                updateAlphaFromPointer(e.clientX);
              }}
              className="w-full h-3 rounded-full relative cursor-pointer border border-black/15 overflow-hidden"
              style={{ background: CHECKER_BG }}
            >
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(to right, transparent, ${solidHex})`,
                }}
              />
              <div
                className="w-3.5 h-3.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)] absolute top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                style={{
                  left: `${opacity * 100}%`,
                  backgroundColor: solidHex,
                }}
              />
            </div>
          )}

          {/* Hex + Eyedropper + Alpha inline row */}
          <div className="flex items-center gap-1.5">
            {hasEyeDropper && (
              <button
                type="button"
                onClick={handleEyeDropper}
                title="屏幕吸管"
                className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 transition ${pillCls} hover:border-[#0d99ff]`}
              >
                <Pipette className="w-3.5 h-3.5" />
              </button>
            )}
            <div
              className={`flex-1 min-w-0 h-7 rounded-md border flex items-center px-2 gap-1 focus-within:border-[#0d99ff] ${pillCls}`}
            >
              <span className={`text-[10px] font-mono select-none ${mutedCls}`}>#</span>
              <input
                type="text"
                aria-label="取色器 Hex"
                value={hexDraft}
                onChange={(e) => {
                  const next = e.target.value;
                  setHexDraft(next);
                  const norm = normalizeHex(next);
                  if (norm && next.replace(/^#/, '').trim().length === 6) {
                    lastEmittedHexRef.current = norm;
                    setHsv((prev) => hexToHsv(norm, prev));
                    onChange(norm);
                  }
                }}
                onBlur={() => commitHexDraft(hexDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitHexDraft(hexDraft);
                }}
                className="!bg-transparent !border-0 flex-1 min-w-0 font-mono text-[11px] uppercase outline-none p-0 leading-none"
              />
            </div>
            {opacity !== undefined && onOpacityChange && (
              <div
                className={`w-14 h-7 rounded-md border flex items-center px-1.5 focus-within:border-[#0d99ff] shrink-0 ${pillCls}`}
              >
                <input
                  type="text"
                  aria-label="取色器不透明度"
                  value={opacityDraft}
                  onChange={(e) => setOpacityDraft(e.target.value)}
                  onBlur={() => commitOpacityDraft(opacityDraft)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitOpacityDraft(opacityDraft);
                  }}
                  className="!bg-transparent !border-0 flex-1 min-w-0 text-right font-mono text-[11px] outline-none p-0 leading-none"
                />
                <span className={`text-[10px] ml-0.5 select-none ${mutedCls}`}>%</span>
              </div>
            )}
          </div>

          {/* Minimal 16px preset dots */}
          {(allowTransparent || (presets && presets.length > 0)) && (
            <div className={`pt-2 border-t flex flex-wrap items-center gap-1.5 ${dividerCls}`}>
              {allowTransparent && (
                <button
                  type="button"
                  title="透明 (Transparent)"
                  onClick={() => onChange('transparent')}
                  className={`w-4 h-4 rounded-[3px] border border-black/20 cursor-pointer ${
                    isTransparent ? 'ring-2 ring-[#0d99ff]' : ''
                  }`}
                  style={{ background: CHECKER_BG }}
                />
              )}
              {presets?.map((item) => {
                const hex = typeof item === 'string' ? item : item.hex;
                const label = typeof item === 'string' ? item : item.label ?? item.hex;
                const active = !isTransparent && solidHex === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    title={label}
                    onClick={() => {
                      const norm = normalizeHex(hex);
                      if (norm) {
                        lastEmittedHexRef.current = norm;
                        setHsv((prev) => hexToHsv(norm, prev));
                        onChange(norm);
                      }
                    }}
                    className={`w-4 h-4 rounded-[3px] border border-black/20 cursor-pointer ${
                      active ? 'ring-2 ring-[#0d99ff]' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
            </div>
          )}
        </div>,
          document.body
        )}
    </div>
  );
};
