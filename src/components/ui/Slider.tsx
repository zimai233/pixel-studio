import React from 'react';
import { Slider as RadixSlider } from 'radix-ui';
import type { CanvasUiTheme } from '../../utils/canvasTheme';

export interface UiSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  uiTheme?: CanvasUiTheme;
  ariaLabel?: string;
  className?: string;
}

export const UiSlider: React.FC<UiSliderProps> = ({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  disabled = false,
  uiTheme = 'light',
  ariaLabel,
  className = '',
}) => {
  const isDark = uiTheme === 'dark';
  const clamped = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

  return (
    <RadixSlider.Root
      value={[clamped]}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      aria-label={ariaLabel}
      onValueChange={([next]) => {
        if (typeof next === 'number' && Number.isFinite(next)) {
          onChange(next);
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className={`relative flex items-center select-none touch-none w-full h-5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${className}`}
    >
      <RadixSlider.Track
        className={`relative grow rounded-full h-[4px] overflow-hidden ${
          isDark ? 'bg-[#444444]' : 'bg-[#e2e2e2]'
        }`}
      >
        <RadixSlider.Range className="absolute h-full rounded-full bg-[#0d99ff]" />
      </RadixSlider.Track>
      <RadixSlider.Thumb
        className={`block w-3 h-3 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.28)] border transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-[#0d99ff]/40 ${
          isDark
            ? 'bg-[#ffffff] border-[#0d99ff]'
            : 'bg-[#ffffff] border-[#0d99ff]'
        }`}
      />
    </RadixSlider.Root>
  );
};
