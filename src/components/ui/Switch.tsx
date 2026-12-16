import React from 'react';
import { Switch as RadixSwitch } from 'radix-ui';
import type { CanvasUiTheme } from '../../utils/canvasTheme';

export interface UiSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  uiTheme?: CanvasUiTheme;
  ariaLabel?: string;
}

export const UiSwitch: React.FC<UiSwitchProps> = ({
  checked,
  onCheckedChange,
  disabled = false,
  uiTheme = 'light',
  ariaLabel,
}) => {
  const isDark = uiTheme === 'dark';

  return (
    <RadixSwitch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={ariaLabel}
      onPointerDown={(e) => e.stopPropagation()}
      className={`w-7 h-4 rounded-full relative transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#0d99ff]/45 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        checked
          ? 'bg-[#0d99ff]'
          : isDark
            ? 'bg-[#4a4a4a]'
            : 'bg-[#d4d4d4]'
      }`}
    >
      <RadixSwitch.Thumb
        className={`block w-3 h-3 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.28)] transition-transform duration-150 ${
          checked ? 'translate-x-[14px]' : 'translate-x-[2px]'
        }`}
      />
    </RadixSwitch.Root>
  );
};
