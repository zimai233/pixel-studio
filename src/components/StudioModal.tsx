import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { CanvasUiTheme } from '../utils/canvasTheme';

export interface StudioModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  uiTheme?: CanvasUiTheme;
  onClose: () => void;
  children: React.ReactNode;
}

export const StudioModal: React.FC<StudioModalProps> = ({
  open,
  title,
  subtitle,
  maxWidthClass = 'max-w-[1440px]',
  uiTheme = 'light',
  onClose,
  children,
}) => {
  const isDark = uiTheme === 'dark';
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.curve-editor, .screen-editor, .record-progress')) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[3px] p-2.5 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title} data-studio={title}
    >
      <div
        className={`w-[96vw] ${maxWidthClass} max-h-[92vh] flex flex-col border rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.28)] overflow-hidden ${
          isDark
            ? 'canvas-dark bg-[#1e1e1e] border-[#3e3e3e] text-[#f5f5f5]'
            : 'bg-[#f5f5f5] border-[#e6e6e6] text-[#1e1e1e]'
        }`}
      >
        <header
          className={`flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b shrink-0 ${
            isDark ? 'bg-[#2c2c2c] border-[#3e3e3e]' : 'bg-[#ffffff] border-[#e6e6e6]'
          }`}
        >
          <div className="min-w-0">
            <h2 className={`text-sm sm:text-[15px] font-semibold truncate ${isDark ? 'text-[#f5f5f5]' : 'text-[#1e1e1e]'}`}>
              {title}
            </h2>
            {subtitle && (
              <p className={`text-[11px] truncate mt-0.5 ${isDark ? 'text-[#a3a3a3]' : 'text-[#6e6e6e]'}`}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className={`p-1.5 rounded-lg border transition ${
              isDark
                ? 'border-[#4a4a4a] bg-[#383838] hover:bg-[#444444] text-[#d4d4d4] hover:text-white'
                : 'border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] text-[#444444] hover:text-[#1e1e1e]'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </header>
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">{children}</div>
      </div>
    </div>
  );
};
