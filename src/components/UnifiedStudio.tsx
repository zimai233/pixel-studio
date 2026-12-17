import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  FileDown,
  FileUp,
  Layers,
  Moon,
  Paintbrush,
  Scissors,
  Settings2,
  Smartphone,
  Sparkles,
  Sun,
  Wand2,
  X,
} from 'lucide-react';
import {
  ensureRasterImageFile,
  isArtCraftMessage,
  sendFileToArtCraft,
} from '../utils/artcraftBridge';
import {
  loadCanvasTheme,
  saveCanvasTheme,
  type CanvasUiTheme,
} from '../utils/canvasTheme';
import {
  loadAiProviderConfig,
  type AiImageProviderConfig,
} from '../services/aiImageGenerator';
import type { CanvasApplyPayload } from '../types/canvas';
import {
  CanvasInlineToolPanel,
  type InlinePanelState,
  type InlineTargetNode,
} from './CanvasInlineToolPanel';
import { StudioModal } from './StudioModal';

const MockupStudio = lazy(() =>
  import('./MockupStudio').then((m) => ({ default: m.MockupStudio }))
);

type WorkspaceKind = 'figcraft' | 'ps' | 'mockup';

async function fileToInlineTarget(rawFile: File): Promise<InlineTargetNode> {
  const file = await ensureRasterImageFile(rawFile);
  const url = URL.createObjectURL(file);
  const dims = await new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || img.width || 512,
        height: img.naturalHeight || img.height || 512,
      });
    img.onerror = () => resolve({ width: 512, height: 512 });
    img.src = url;
  });
  return {
    id: `asset-${Date.now()}`,
    title: file.name.replace(/\.[^.]+$/, '') || '画布素材',
    file,
    url,
    naturalWidth: dims.width,
    naturalHeight: dims.height,
  };
}

export const UnifiedStudio: React.FC = () => {
  const [uiTheme, setUiTheme] = useState<CanvasUiTheme>(() => loadCanvasTheme());
  const isDark = uiTheme === 'dark';

  const [workspace, setWorkspace] = useState<WorkspaceKind>('figcraft');
  const [figReady, setFigReady] = useState(false);
  const [psMounted, setPsMounted] = useState(false);
  const [psReady, setPsReady] = useState(false);

  const [figCapturedFile, setFigCapturedFile] = useState<File | null>(null);
  const [psCapturedFile, setPsCapturedFile] = useState<File | null>(null);
  const [mockupFile, setMockupFile] = useState<{ file: File; token: number } | null>(null);

  const [aiConfig, setAiConfig] = useState<AiImageProviderConfig>(() => loadAiProviderConfig());
  const [toolPanel, setToolPanel] = useState<InlinePanelState | null>(null);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const figIframeRef = useRef<HTMLIFrameElement | null>(null);
  const psIframeRef = useRef<HTMLIFrameElement | null>(null);
  const pendingPsFilesRef = useRef<File[]>([]);
  const pendingFigFilesRef = useRef<File[]>([]);
  const aiMenuRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const warmedRef = useRef(false);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Close AI dropdown on outside click
  useEffect(() => {
    if (!aiMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (aiMenuRef.current && !aiMenuRef.current.contains(e.target as Node)) {
        setAiMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [aiMenuOpen]);

  // Background warm-prefetch PhotoCraft WASM chunks into Service Worker cache once FigCraft is ready
  useEffect(() => {
    if (!figReady || warmedRef.current) return;
    warmedRef.current = true;
    const warm = () => {
      const urls = [
        './photocraft/photocraft-web-boot-a84ceaca6ab37a7e.js',
        './photocraft/photocraft-web-boot-a84ceaca6ab37a7e_bg.wasm',
        './photocraft/app/parts.txt',
        './photocraft/app/photocraft-web.js',
        './photocraft/app/photocraft-web-546203b0e836c332.part-aa',
        './photocraft/app/photocraft-web-546203b0e836c332.part-ab',
      ];
      urls.forEach((u) => {
        fetch(u, { priority: 'low' } as RequestInit).catch(() => {});
      });
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    if (typeof ric === 'function') {
      ric(warm);
    } else {
      setTimeout(warm, 1200);
    }
  }, [figReady]);

  const pushToFigCraft = useCallback(
    (file: File) => {
      setWorkspace('figcraft');
      if (figReady && figIframeRef.current) {
        sendFileToArtCraft(figIframeRef.current, file);
        notify(`已放入画布: ${file.name}`);
      } else {
        pendingFigFilesRef.current.push(file);
      }
    },
    [figReady, notify]
  );

  const pushToPhotoCraft = useCallback(
    async (rawFile: File) => {
      const file = await ensureRasterImageFile(rawFile);
      setPsMounted(true);
      setWorkspace('ps');
      if (psReady && psIframeRef.current) {
        sendFileToArtCraft(psIframeRef.current, file);
        notify(`已在 PS 中打开: ${file.name}`);
      } else {
        pendingPsFilesRef.current.push(file);
      }
    },
    [psReady, notify]
  );

  const pushToMockup = useCallback(
    async (rawFile?: File | null) => {
      if (rawFile) {
        const file = await ensureRasterImageFile(rawFile);
        setMockupFile({ file, token: Date.now() });
      }
      setWorkspace('mockup');
    },
    []
  );

  // Listen to bridge messages from FigCraft and PhotoCraft
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const isFig =
        figIframeRef.current?.contentWindow &&
        event.source === figIframeRef.current.contentWindow;
      const isPs =
        psIframeRef.current?.contentWindow &&
        event.source === psIframeRef.current.contentWindow;
      if (!isFig && !isPs) return;

      if (isFig && isArtCraftMessage(event.data, 'figcraft')) {
        if (event.data.type === 'artcraft:ready') {
          setFigReady(true);
          if (pendingFigFilesRef.current.length > 0) {
            const list = pendingFigFilesRef.current.splice(0);
            list.forEach((f) => sendFileToArtCraft(figIframeRef.current, f));
          }
        } else if (
          event.data.type === 'artcraft:selection-captured' ||
          event.data.type === 'artcraft:exported'
        ) {
          setFigCapturedFile(event.data.file);
        } else if (event.data.type === 'artcraft:error') {
          notify(event.data.message);
        }
      } else if (isPs && isArtCraftMessage(event.data, 'photocraft')) {
        if (event.data.type === 'artcraft:ready') {
          setPsReady(true);
          if (pendingPsFilesRef.current.length > 0) {
            const list = pendingPsFilesRef.current.splice(0);
            list.forEach((f) => sendFileToArtCraft(psIframeRef.current, f));
          }
        } else if (
          event.data.type === 'artcraft:exported' ||
          event.data.type === 'artcraft:selection-captured'
        ) {
          setPsCapturedFile(event.data.file);
          notify(`已同步 PS 导出: ${event.data.filename}`);
        } else if (event.data.type === 'artcraft:error') {
          notify(event.data.message);
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [notify]);

  const handleToggleTheme = () => {
    const next: CanvasUiTheme = isDark ? 'light' : 'dark';
    setUiTheme(next);
    saveCanvasTheme(next);
  };

  const openToolWithFile = async (
    kind: 'matting' | 'restore' | 'compress',
    rawFile?: File | null
  ) => {
    setAiMenuOpen(false);
    if (!rawFile) {
      // Prompt file picker
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = kind === 'compress';
      input.onchange = async () => {
        const files = input.files ? Array.from(input.files) : [];
        if (files.length === 0) return;
        const targets = await Promise.all(files.map(fileToInlineTarget));
        if (kind === 'compress') {
          setToolPanel({ kind: 'compress', nodes: targets });
        } else {
          setToolPanel({ kind, node: targets[0] });
        }
      };
      input.click();
      return;
    }
    const target = await fileToInlineTarget(rawFile);
    if (kind === 'compress') {
      setToolPanel({ kind: 'compress', nodes: [target] });
    } else {
      setToolPanel({ kind, node: target });
    }
  };

  const handleToolApply = (_sourceId: string | null, payload: CanvasApplyPayload) => {
    setToolPanel(null);
    if (workspace === 'ps') {
      void pushToPhotoCraft(payload.file);
    } else {
      pushToFigCraft(payload.file);
    }
  };

  const pillCls = isDark
    ? 'bg-[#2c2c2c]/95 border-[#3e3e3e] text-[#f5f5f5] shadow-[0_8px_28px_rgba(0,0,0,0.48),0_0_0_0.5px_rgba(255,255,255,0.08)]'
    : 'bg-[#ffffff]/95 border-[#e6e6e6] text-[#1e1e1e] shadow-[0_4px_20px_rgba(0,0,0,0.10),0_0_0_0.5px_rgba(0,0,0,0.06)]';
  const mutedCls = isDark ? 'text-[#a3a3a3]' : 'text-[#6e6e6e]';
  const hoverItemCls = isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]';

  const activeCapture = workspace === 'figcraft' ? figCapturedFile : workspace === 'ps' ? psCapturedFile : null;

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden select-none ${
        isDark ? 'canvas-dark bg-[#1e1e1e] text-[#f5f5f5]' : 'bg-[#f5f5f5] text-[#1e1e1e]'
      }`}
    >
      {/* 1. Primary Canvas: FigCraft (Always mounted, full 100vw x 100vh) */}
      <div
        hidden={workspace !== 'figcraft'}
        className={`fixed inset-0 z-10 ${isDark ? 'bg-[#2c2c2c]' : 'bg-[#f5f5f5]'}`}
      >
        {!figReady && (
          <div
            className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 text-xs ${
              isDark ? 'bg-[#1e1e1e] text-[#a3a3a3]' : 'bg-[#f5f5f5] text-[#6e6e6e]'
            }`}
          >
            <div className="w-6 h-6 rounded-full border-2 border-[#0d99ff] border-t-transparent animate-spin" />
            <span>正在启动 FigCraft 画布…</span>
          </div>
        )}
        <iframe
          ref={figIframeRef}
          src="./figcraft/index.html"
          title="FigCraft Canvas"
          className="w-full h-full border-0 block"
          allow="clipboard-read; clipboard-write"
        />
      </div>

      {/* 2. PS Studio: PhotoCraft (Mounted on demand & kept alive for zero-reload switching) */}
      {psMounted && (
        <div
          hidden={workspace !== 'ps'}
          className={`fixed inset-0 z-10 ${isDark ? 'bg-[#1e1e1e]' : 'bg-[#262626]'}`}
        >
          {!psReady && (
            <div
              className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 text-xs ${
                isDark ? 'bg-[#1e1e1e] text-[#a3a3a3]' : 'bg-[#f5f5f5] text-[#6e6e6e]'
              }`}
            >
              <div className="w-6 h-6 rounded-full border-2 border-[#0d99ff] border-t-transparent animate-spin" />
              <span>正在启动 PhotoCraft (PS)…</span>
            </div>
          )}
          <iframe
            ref={psIframeRef}
            src="./photocraft/index.html"
            title="PhotoCraft PS"
            className="w-full h-full border-0 block"
            allow="clipboard-read; clipboard-write"
          />
        </div>
      )}

      {/* 3. Fullscreen 3D Mockup Studio */}
      {workspace === 'mockup' && (
        <div
          className={`fixed inset-0 z-20 pt-14 px-3 pb-3 overflow-hidden ${
            isDark ? 'bg-[#1e1e1e]' : 'bg-[#f5f5f5]'
          }`}
        >
          <Suspense
            fallback={
              <div className="h-full flex items-center justify-center text-xs text-[#6e6e6e]">
                正在加载 3D 样机…
              </div>
            }
          >
            <MockupStudio
              active
              uiTheme={uiTheme}
              externalFile={mockupFile}
              onApplyToCanvas={(payload) => pushToFigCraft(payload.file)}
            />
          </Suspense>
        </div>
      )}

      {/* Unified Floating Studio Dock (Figma UI3 style, non-intrusive) */}
      <div
        className={`fixed top-2.5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 p-1 rounded-[12px] border backdrop-blur-md text-[11px] ${pillCls}`}
      >
        <button
          type="button"
          onClick={() => setWorkspace('figcraft')}
          className={`px-2.5 py-1.5 rounded-[8px] flex items-center gap-1.5 font-medium transition ${
            workspace === 'figcraft'
              ? 'bg-[#0d99ff] text-white font-semibold'
              : hoverItemCls
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>画布 (FigCraft)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPsMounted(true);
            setWorkspace('ps');
          }}
          className={`px-2.5 py-1.5 rounded-[8px] flex items-center gap-1.5 font-medium transition ${
            workspace === 'ps'
              ? 'bg-[#0d99ff] text-white font-semibold'
              : hoverItemCls
          }`}
        >
          <Paintbrush className="w-3.5 h-3.5" />
          <span>PS (PhotoCraft)</span>
        </button>

        <button
          type="button"
          onClick={() => void pushToMockup(activeCapture)}
          className={`px-2.5 py-1.5 rounded-[8px] flex items-center gap-1.5 font-medium transition ${
            workspace === 'mockup'
              ? 'bg-[#0d99ff] text-white font-semibold'
              : hoverItemCls
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>3D 样机</span>
        </button>

        <span className={`w-px h-4 mx-0.5 ${isDark ? 'bg-[#3e3e3e]' : 'bg-[#e6e6e6]'}`} />

        {/* AI & Image Tools Dropdown */}
        <div ref={aiMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setAiMenuOpen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-[8px] flex items-center gap-1 font-medium transition ${hoverItemCls}`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span>AI 工具</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {aiMenuOpen && (
            <div
              className={`absolute left-0 top-full mt-1.5 w-44 rounded-[12px] border p-1 space-y-0.5 text-[11px] backdrop-blur-md ${pillCls}`}
            >
              <button
                type="button"
                onClick={() => {
                  setAiMenuOpen(false);
                  setToolPanel({ kind: 'ai', mode: 'txt2img', node: null });
                }}
                className={`w-full px-2.5 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>AI 生图</span>
              </button>
              <button
                type="button"
                onClick={() => void openToolWithFile('matting', activeCapture)}
                className={`w-full px-2.5 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <Scissors className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>AI 抠图</span>
              </button>
              <button
                type="button"
                onClick={() => void openToolWithFile('restore', activeCapture)}
                className={`w-full px-2.5 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <Wand2 className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>高清修复</span>
              </button>
              <button
                type="button"
                onClick={() => void openToolWithFile('compress', activeCapture)}
                className={`w-full px-2.5 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <FileDown className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>压缩转换</span>
              </button>
              <div className={`my-1 border-t ${isDark ? 'border-[#3c3c3c]' : 'border-[#ebebeb]'}`} />
              <button
                type="button"
                onClick={() => {
                  setAiMenuOpen(false);
                  setToolPanel({ kind: 'ai-settings' });
                }}
                className={`w-full px-2.5 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <Settings2 className={`w-3.5 h-3.5 ${mutedCls}`} />
                <span>AI 接口配置</span>
              </button>
            </div>
          )}
        </div>

        {/* Import file directly into active engine */}
        {workspace !== 'mockup' && (
          <label
            title="导入图片 / SVG / .fig / .psd"
            className={`px-2 py-1.5 rounded-[8px] flex items-center gap-1 cursor-pointer transition ${hoverItemCls}`}
          >
            <FileUp className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span className="hidden sm:inline">导入</span>
            <input
              type="file"
              accept={workspace === 'ps' ? 'image/*,.psd' : 'image/*,.svg,.fig,.json'}
              multiple
              className="hidden"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                files.forEach((f) => {
                  if (workspace === 'ps') void pushToPhotoCraft(f);
                  else pushToFigCraft(f);
                });
                e.currentTarget.value = '';
              }}
            />
          </label>
        )}

        <button
          type="button"
          onClick={handleToggleTheme}
          title={isDark ? '切换浅色主题' : '切换深色主题'}
          className={`p-1.5 rounded-[8px] transition ${hoverItemCls}`}
        >
          {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Contextual Fusion Action Pill (Appears when user copies Ctrl+C or exports a frame/graphic) */}
      {activeCapture && workspace !== 'mockup' && (
        <div
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 p-1.5 rounded-[12px] border backdrop-blur-md text-[11px] ${pillCls}`}
        >
          <span className={`px-2 font-medium truncate max-w-[140px] ${mutedCls}`}>
            {activeCapture.name}
          </span>
          <ArrowRight className={`w-3 h-3 shrink-0 ${mutedCls}`} />

          {workspace === 'figcraft' ? (
            <button
              type="button"
              onClick={() => void pushToPhotoCraft(activeCapture)}
              className="px-2.5 py-1 rounded-[8px] bg-[#0d99ff] hover:bg-[#007be5] text-white font-semibold flex items-center gap-1"
            >
              <Paintbrush className="w-3 h-3" />
              送入 PS 编辑
            </button>
          ) : (
            <button
              type="button"
              onClick={() => pushToFigCraft(activeCapture)}
              className="px-2.5 py-1 rounded-[8px] bg-[#0d99ff] hover:bg-[#007be5] text-white font-semibold flex items-center gap-1"
            >
              <Layers className="w-3 h-3" />
              放回 FigCraft
            </button>
          )}

          <button
            type="button"
            onClick={() => void pushToMockup(activeCapture)}
            className={`px-2 py-1 rounded-[8px] flex items-center gap-1 transition ${hoverItemCls}`}
          >
            <Smartphone className="w-3 h-3 text-[#0d99ff]" />
            3D 样机
          </button>

          <button
            type="button"
            onClick={() => void openToolWithFile('matting', activeCapture)}
            className={`px-2 py-1 rounded-[8px] flex items-center gap-1 transition ${hoverItemCls}`}
          >
            <Scissors className="w-3 h-3 text-[#0d99ff]" />
            抠图
          </button>

          <button
            type="button"
            onClick={() => void openToolWithFile('restore', activeCapture)}
            className={`px-2 py-1 rounded-[8px] flex items-center gap-1 transition ${hoverItemCls}`}
          >
            <Wand2 className="w-3 h-3 text-[#0d99ff]" />
            修复
          </button>

          <button
            type="button"
            onClick={() =>
              workspace === 'figcraft' ? setFigCapturedFile(null) : setPsCapturedFile(null)
            }
            aria-label="关闭快捷栏"
            className={`p-1 rounded-[6px] transition ${hoverItemCls} ${mutedCls}`}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* AI & Raster Tools Modal (Unified Figma UI3 theme) */}
      <StudioModal
        open={Boolean(toolPanel)}
        title={
          toolPanel?.kind === 'ai'
            ? 'AI 生图'
            : toolPanel?.kind === 'ai-settings'
              ? 'AI 接口配置'
              : toolPanel?.kind === 'matting'
                ? 'AI 抠图'
                : toolPanel?.kind === 'restore'
                  ? '高清修复'
                  : '格式压缩'
        }
        maxWidthClass="max-w-lg"
        uiTheme={uiTheme}
        onClose={() => setToolPanel(null)}
      >
        {toolPanel && (
          <CanvasInlineToolPanel
            embedded
            panel={toolPanel}
            uiTheme={uiTheme}
            aiConfig={aiConfig}
            onSaveAiConfig={setAiConfig}
            onSwitchPanel={setToolPanel}
            onApplyToCanvas={handleToolApply}
            onAiGenerated={(result) => {
              setToolPanel(null);
              result.items.forEach((item) => {
                if (workspace === 'ps') void pushToPhotoCraft(item.file);
                else pushToFigCraft(item.file);
              });
            }}
          />
        )}
      </StudioModal>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-[#1e1e1e]/95 border border-white/10 text-white text-xs font-medium shadow-lg pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
};
