import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface StudioModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const StudioModal: React.FC<StudioModalProps> = ({
  open,
  title,
  subtitle,
  maxWidthClass = 'max-w-[1440px]',
  onClose,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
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
      aria-label={title}
    >
      <div
        className={`w-[96vw] ${maxWidthClass} max-h-[92vh] flex flex-col bg-[#f5f5f5] border border-[#e6e6e6] rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.28)] overflow-hidden`}
      >
        <header className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-[#ffffff] border-b border-[#e6e6e6] shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-[15px] font-semibold text-[#1e1e1e] truncate">{title}</h2>
            {subtitle && (
              <p className="text-[11px] text-[#6e6e6e] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="p-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] text-[#444444] hover:text-[#1e1e1e] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </header>
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">{children}</div>
      </div>
    </div>
  );
};
