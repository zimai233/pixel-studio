import React from 'react';
import { Select as RadixSelect } from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import type { CanvasUiTheme } from '../../utils/canvasTheme';

export interface UiSelectOption {
  value: string;
  label: string;
}

export interface UiSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly UiSelectOption[];
  uiTheme?: CanvasUiTheme;
  ariaLabel?: string;
  placeholder?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
}

export const UiSelect: React.FC<UiSelectProps> = ({
  value,
  onValueChange,
  options,
  uiTheme = 'light',
  ariaLabel,
  placeholder,
  size = 'sm',
  disabled = false,
  className = '',
}) => {
  const isDark = uiTheme === 'dark';

  const triggerCls = isDark
    ? 'bg-[#383838] border-[#4a4a4a] text-[#f5f5f5] hover:border-[#606060]'
    : 'bg-[#f5f5f5] border-[#e6e6e6] text-[#1e1e1e] hover:border-[#cfcfcf]';

  const contentCls = isDark
    ? 'bg-[#2c2c2c] border-[#3e3e3e] text-[#f5f5f5] shadow-[0_12px_32px_rgba(0,0,0,0.55)]'
    : 'bg-[#ffffff] border-[#e6e6e6] text-[#1e1e1e] shadow-[0_8px_24px_rgba(0,0,0,0.14)]';

  const itemCls = isDark
    ? 'focus:bg-[#383838] data-[highlighted]:bg-[#383838] text-[#f5f5f5]'
    : 'focus:bg-[#e5f4ff] data-[highlighted]:bg-[#e5f4ff] text-[#1e1e1e]';

  return (
    <RadixSelect.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <RadixSelect.Trigger
        aria-label={ariaLabel}
        onPointerDown={(e) => e.stopPropagation()}
        className={`inline-flex items-center justify-between gap-1.5 rounded-lg border outline-none transition focus:border-[#0d99ff] disabled:opacity-45 disabled:cursor-not-allowed ${
          size === 'sm' ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-xs'
        } ${triggerCls} ${className}`}
      >
        <RadixSelect.Value placeholder={placeholder} />
        <RadixSelect.Icon className="shrink-0 opacity-65">
          <ChevronDown className="w-3.5 h-3.5" />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>

      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={4}
          onPointerDown={(e) => e.stopPropagation()}
          className={`z-[95] min-w-[var(--radix-select-trigger-width)] max-h-60 overflow-hidden rounded-[10px] border p-1 ${contentCls}`}
        >
          <RadixSelect.Viewport className="space-y-0.5">
            {options.map((opt) => (
              <RadixSelect.Item
                key={opt.value}
                value={opt.value}
                className={`relative flex items-center justify-between gap-2 rounded-[6px] px-2 py-1.5 text-[11px] outline-none select-none cursor-pointer transition ${itemCls}`}
              >
                <RadixSelect.ItemText>{opt.label}</RadixSelect.ItemText>
                <RadixSelect.ItemIndicator>
                  <Check className="w-3 h-3 text-[#0d99ff]" />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
};
