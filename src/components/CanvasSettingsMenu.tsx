import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Grid2x2,
  ImagePlus,
  Keyboard,
  LayoutGrid,
  Magnet,
  Map as MapIcon,
  Menu,
  Moon,
  Ruler,
  Settings2,
  Sun,
} from 'lucide-react';
import type { AiImageProviderConfig } from '../services/aiImageGenerator';
import type { CanvasUiTheme } from '../utils/canvasTheme';

export interface CanvasSettingsMenuProps {
  uiTheme: CanvasUiTheme;
  showDotGrid: boolean;
  showRulers: boolean;
  snapEnabled: boolean;
  showMinimap: boolean;
  showEdges: boolean;
  hasNodes: boolean;
  aiConfig: AiImageProviderConfig;
  compact?: boolean;
  onToggleTheme: () => void;
  onToggleDotGrid: () => void;
  onToggleRulers: () => void;
  onToggleSnap: () => void;
  onToggleMinimap: () => void;
  onToggleEdges: () => void;
  onArrangeGrid: () => void;
  onLoadSamples: () => void;
  onOpenAiSettings: () => void;
}

const SHORTCUT_ITEMS: Array<[string, string]> = [
  ['Shift + 拖拽角/边', '等比拉伸缩放'],
  ['Alt + 拖拽角/边', '以中心对称缩放'],
  ['Shift + Alt + 拖拽', '中心等比缩放'],
  ['Alt + 拖拽图层', '原地复制并移动'],
  ['Shift + 拖拽图层', '水平/垂直轴向锁定'],
  ['画图时 Shift/Alt/空格', '正圆方/中心/边画边移'],
  ['0–9 数字键', '设透明度(连按设两位)'],
  ['Shift + H / V', '图片水平 / 垂直翻转'],
  ['Alt + A/D/W/S/H/V', '多选六向对齐'],
  ['空格 + 拖拽', '临时抓手平移画布'],
  ['Ctrl+滚轮 / +/-/0', '缩放画布 / 100%'],
  ['Shift + 1 / 2 / 0', '全览 / 聚焦 / 100%'],
  ['方向键 / Shift+方向键', '微调 1px / 10px'],
  ['Ctrl/Cmd + C / V / D', '复制 / 粘贴 / 创建副本'],
  ['] / [ / Ctrl+]/[', '调整图层叠放顺序'],
  ['Ctrl+Shift+L / H', '锁定解锁 / 显示隐藏'],
  ['Shift + R / G', '开关标尺 / 点阵网格'],
  ['Ctrl/Cmd + \\', '收起或展开侧边栏'],
];

export const CanvasSettingsMenu: React.FC<CanvasSettingsMenuProps> = ({
  uiTheme,
  showDotGrid,
  showRulers,
  snapEnabled,
  showMinimap,
  showEdges,
  hasNodes,
  aiConfig,
  compact = false,
  onToggleTheme,
  onToggleDotGrid,
  onToggleRulers,
  onToggleSnap,
  onToggleMinimap,
  onToggleEdges,
  onArrangeGrid,
  onLoadSamples,
  onOpenAiSettings,
}) => {
  const isDark = uiTheme === 'dark';
  const [open, setOpen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 56, left: 12 });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updateMenuPos = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = 256;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.left));
    const top = Math.min(window.innerHeight - 120, rect.bottom + 6);
    setMenuPos({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return;
    updateMenuPos();
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('resize', updateMenuPos);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', updateMenuPos);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, updateMenuPos]);

  const menuCls = isDark
    ? 'bg-[#2c2c2c] border-[#3e3e3e] text-[#f5f5f5] shadow-[0_12px_36px_rgba(0,0,0,0.55),0_0_0_0.5px_rgba(255,255,255,0.08)]'
    : 'bg-[#ffffff] border-[#e6e6e6] text-[#1e1e1e] shadow-[0_8px_28px_rgba(0,0,0,0.14),0_0_0_0.5px_rgba(0,0,0,0.06)]';
  const dividerCls = isDark ? 'border-[#3c3c3c]' : 'border-[#ebebeb]';
  const mutedCls = isDark ? 'text-[#a3a3a3]' : 'text-[#6e6e6e]';
  const rowHoverCls = isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]';

  const renderToggleRow = (
    icon: React.ReactNode,
    label: string,
    checked: boolean,
    onClick: () => void,
    shortcut?: string
  ) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-[11px] transition ${rowHoverCls}`}
    >
      <span className="flex items-center gap-2 min-w-0">
        <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
          {checked ? <Check className="w-3.5 h-3.5 text-[#0d99ff]" /> : null}
        </span>
        <span className={mutedCls}>{icon}</span>
        <span className="truncate">{label}</span>
      </span>
      {shortcut && <span className={`text-[10px] font-mono shrink-0 ${mutedCls}`}>{shortcut}</span>}
    </button>
  );

  return (
    <div ref={rootRef} className="relative" onPointerDown={(e) => e.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title="画布偏好设置"
        className={`flex items-center gap-1 rounded-lg transition ${
          compact ? 'px-1.5 py-1 text-[11px]' : 'px-2 py-1 text-[11px]'
        } ${
          open
            ? isDark
              ? 'bg-[#383838] text-[#f5f5f5]'
              : 'bg-[#f0f0f0] text-[#1e1e1e]'
            : isDark
              ? 'text-[#a3a3a3] hover:bg-[#383838] hover:text-[#f5f5f5]'
              : 'text-[#6e6e6e] hover:bg-[#f0f0f0] hover:text-[#1e1e1e]'
        }`}
      >
        <Menu className="w-3.5 h-3.5" />
        <ChevronDown className="w-3 h-3 opacity-75" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: menuPos.top, left: menuPos.left }}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className={`fixed z-[90] w-64 max-h-[80vh] overflow-y-auto rounded-xl border p-1.5 space-y-1.5 text-xs ${menuCls}`}
          >
          {/* Theme */}
          <div className="p-1 space-y-1.5">
            <span className={`block px-1.5 text-[10px] font-semibold ${mutedCls}`}>界面主题</span>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => {
                  if (isDark) onToggleTheme();
                }}
                className={`py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 ${
                  !isDark
                    ? 'bg-[#e5f4ff] border-[#0d99ff] text-[#007be5]'
                    : 'border-[#4a4a4a] bg-[#383838] text-[#d4d4d4] hover:bg-[#444444]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                浅色
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isDark) onToggleTheme();
                }}
                className={`py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 ${
                  isDark
                    ? 'bg-[#1f3952] border-[#0d99ff] text-[#7cc4fa]'
                    : 'border-[#e6e6e6] bg-[#f5f5f5] text-[#444444] hover:bg-[#ebebeb]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                深色
              </button>
            </div>
          </div>

          <div className={`border-t pt-1 ${dividerCls}`}>
            <span className={`block px-2.5 py-1 text-[10px] font-semibold ${mutedCls}`}>
              视图与辅助
            </span>
            {renderToggleRow(<Grid2x2 className="w-3.5 h-3.5" />, '点阵网格', showDotGrid, onToggleDotGrid, '⇧G')}
            {renderToggleRow(<Ruler className="w-3.5 h-3.5" />, '像素标尺', showRulers, onToggleRulers, '⇧R')}
            {renderToggleRow(<Magnet className="w-3.5 h-3.5" />, '智能对齐吸附', snapEnabled, onToggleSnap)}
            {renderToggleRow(<MapIcon className="w-3.5 h-3.5" />, '画布小地图', showMinimap, onToggleMinimap)}
            {renderToggleRow(<GitBranch className="w-3.5 h-3.5" />, '衍生连线', showEdges, onToggleEdges)}
          </div>

          <div className={`border-t pt-1 ${dividerCls}`}>
            <span className={`block px-2.5 py-1 text-[10px] font-semibold ${mutedCls}`}>
              工作区工具
            </span>
            <button
              type="button"
              disabled={!hasNodes}
              onClick={() => {
                onArrangeGrid();
                setOpen(false);
              }}
              className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-[11px] disabled:opacity-40 transition ${rowHoverCls}`}
            >
              <LayoutGrid className={`w-3.5 h-3.5 ${mutedCls}`} />
              <span>网格整理全部图层</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onLoadSamples();
                setOpen(false);
              }}
              className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-[11px] transition ${rowHoverCls}`}
            >
              <ImagePlus className={`w-3.5 h-3.5 ${mutedCls}`} />
              <span>载入示例作品到画布</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenAiSettings();
                setOpen(false);
              }}
              className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-[11px] transition ${rowHoverCls}`}
            >
              <span className="flex items-center gap-2">
                <Settings2 className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>AI 生图接口配置</span>
              </span>
              <span
                className={`w-2 h-2 rounded-full ${
                  aiConfig.provider === 'mock-demo' ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
              />
            </button>
          </div>

          <div className={`border-t pt-1 ${dividerCls}`}>
            <button
              type="button"
              onClick={() => setShowShortcuts((v) => !v)}
              className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-[11px] transition ${rowHoverCls}`}
            >
              <span className="flex items-center gap-2">
                <Keyboard className={`w-3.5 h-3.5 ${mutedCls}`} />
                <span>快捷键速查</span>
              </span>
              {showShortcuts ? (
                <ChevronDown className={`w-3.5 h-3.5 ${mutedCls}`} />
              ) : (
                <ChevronRight className={`w-3.5 h-3.5 ${mutedCls}`} />
              )}
            </button>
            {showShortcuts && (
              <div className="px-2 pb-1.5 pt-1 space-y-1">
                {SHORTCUT_ITEMS.map(([keys, desc]) => (
                  <div key={keys} className="flex items-center justify-between gap-2 text-[10px]">
                    <span className={`font-mono ${isDark ? 'text-[#7cc4fa]' : 'text-[#007be5]'}`}>{keys}</span>
                    <span className={mutedCls}>{desc}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
