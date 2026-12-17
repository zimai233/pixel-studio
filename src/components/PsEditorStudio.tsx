import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  FileDown,
  FileUp,
  Layers,
  Maximize2,
  Minimize2,
  Moon,
  Scissors,
  Smartphone,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  isArtCraftMessage,
  sendFileToArtCraft,
  setArtCraftTheme,
} from '../utils/artcraftBridge';
import type { CanvasApplyMode, CanvasApplyPayload } from '../types/canvas';
import type { CanvasUiTheme } from '../utils/canvasTheme';

export type PsEditorLoadMode = 'replace' | 'layer';

export interface PsEditorIncoming {
  file: File;
  mode: PsEditorLoadMode;
  token: number;
}

export interface PsEditorStudioProps {
  active?: boolean;
  uiTheme?: CanvasUiTheme;
  externalFile?: PsEditorIncoming | null;
  externalFiles?: { files: File[]; token: number } | null;
  canReplaceCanvasNode?: boolean;
  onApplyToCanvas?: (payload: CanvasApplyPayload) => void;
  onClose?: () => void;
  onSendToFigCraft?: (file: File) => void;
  onSendToMatting?: (file: File) => void;
  onSendToRestore?: (file: File) => void;
  onSendToMockup?: (file: File) => void;
  onSendToCompress?: (file: File) => void;
}

export const PsEditorStudio: React.FC<PsEditorStudioProps> = ({
  active = true,
  uiTheme = 'light',
  externalFile,
  externalFiles,
  canReplaceCanvasNode,
  onApplyToCanvas,
  onClose,
  onSendToFigCraft,
  onSendToMatting,
  onSendToRestore,
  onSendToMockup,
  onSendToCompress,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastHandledTokenRef = useRef<number>(0);
  const lastBatchTokenRef = useRef<number>(0);
  const pendingIncomingRef = useRef<PsEditorIncoming | null>(null);
  const pendingBatchRef = useRef<{ files: File[]; token: number } | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const [initialTheme] = useState<CanvasUiTheme>(uiTheme);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<CanvasUiTheme>(uiTheme);
  const [fullscreen, setFullscreen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastExportedFile, setLastExportedFile] = useState<File | null>(null);

  useEffect(() => {
    setTheme(uiTheme);
    if (ready) {
      setArtCraftTheme(iframeRef.current, uiTheme);
    }
  }, [uiTheme, ready]);

  const showStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  const applyIncoming = useCallback(
    async (incoming: PsEditorIncoming) => {
      if (incoming.token === lastHandledTokenRef.current) return;
      if (!ready) {
        pendingIncomingRef.current = incoming;
        return;
      }
      lastHandledTokenRef.current = incoming.token;
      pendingIncomingRef.current = null;
      sendFileToArtCraft(iframeRef.current, incoming.file);
      showStatus(`已导入：${incoming.file.name}`);
    },
    [ready, showStatus]
  );

  const applyIncomingBatch = useCallback(
    async (batch: { files: File[]; token: number }) => {
      if (batch.token === lastBatchTokenRef.current || batch.files.length === 0) return;
      if (!ready) {
        pendingBatchRef.current = batch;
        return;
      }
      lastBatchTokenRef.current = batch.token;
      pendingBatchRef.current = null;
      for (const f of batch.files) {
        sendFileToArtCraft(iframeRef.current, f);
      }
      showStatus(`已导入 ${batch.files.length} 个文件`);
    },
    [ready, showStatus]
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || event.source !== iframeWin) return;
      if (!isArtCraftMessage(event.data, 'photocraft')) return;

      if (event.data.type === 'artcraft:ready') {
        setReady(true);
        setArtCraftTheme(iframeRef.current, theme);
        if (pendingIncomingRef.current) {
          void applyIncoming(pendingIncomingRef.current);
        } else if (pendingBatchRef.current) {
          void applyIncomingBatch(pendingBatchRef.current);
        }
      } else if (
        event.data.type === 'artcraft:exported' ||
        event.data.type === 'artcraft:selection-captured'
      ) {
        setLastExportedFile(event.data.file);
        showStatus(`已同步导出：${event.data.filename}`);
      } else if (event.data.type === 'artcraft:error') {
        showStatus(event.data.message);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [applyIncoming, applyIncomingBatch, showStatus, theme]);

  useEffect(() => {
    if (!externalFile) return;
    if (externalFile.token === lastHandledTokenRef.current) return;
    if (!ready) {
      pendingIncomingRef.current = externalFile;
      return;
    }
    void applyIncoming(externalFile);
  }, [externalFile, ready, applyIncoming]);

  useEffect(() => {
    if (!externalFiles || externalFiles.files.length === 0) return;
    if (externalFiles.token === lastBatchTokenRef.current) return;
    if (!ready) {
      pendingBatchRef.current = externalFiles;
      return;
    }
    void applyIncomingBatch(externalFiles);
  }, [externalFiles, ready, applyIncomingBatch]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  useEffect(() => {
    if (!active && fullscreen) setFullscreen(false);
  }, [active, fullscreen]);

  const handleLoadFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!ready) {
      showStatus('PS 初始化中…');
      return;
    }
    const list = Array.from(files);
    for (const f of list) {
      sendFileToArtCraft(iframeRef.current, f);
    }
    showStatus(`已导入 ${list.length} 个文件`);
  };

  const resolveOutputFile = (): File | null => {
    if (lastExportedFile) return lastExportedFile;
    showStatus('请先在 PhotoCraft 中导出图片（文件 → 导出），将自动同步回画布');
    return null;
  };

  const handleSendTo = (target: 'figcraft' | 'matting' | 'restore' | 'mockup' | 'compress') => {
    const file = resolveOutputFile();
    if (!file) return;
    if (target === 'figcraft') onSendToFigCraft?.(file);
    else if (target === 'matting') onSendToMatting?.(file);
    else if (target === 'restore') onSendToRestore?.(file);
    else if (target === 'mockup') onSendToMockup?.(file);
    else onSendToCompress?.(file);
  };

  const handleApplyToCanvas = (mode: CanvasApplyMode) => {
    if (!onApplyToCanvas || busy) return;
    setBusy(true);
    try {
      const file = resolveOutputFile();
      if (!file) return;
      onApplyToCanvas({
        file,
        mode,
        tag: 'PhotoCraft',
        title: file.name.replace(/\.[^.]+$/, '') || 'PS 精修',
      });
    } finally {
      setBusy(false);
    }
  };

  const isDark = theme === 'dark';

  return (
    <div
      className={
        fullscreen || onClose
          ? `fixed inset-0 z-50 flex flex-col p-2.5 gap-2 ${
              isDark ? 'canvas-dark bg-[#1e1e1e] text-[#f5f5f5]' : 'bg-[#f5f5f5] text-[#1e1e1e]'
            }`
          : `flex flex-col border rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.06)] overflow-hidden ${
              isDark ? 'canvas-dark bg-[#2c2c2c] border-[#3e3e3e] text-[#f5f5f5]' : 'bg-[#ffffff] border-[#e6e6e6] text-[#1e1e1e]'
            }`
      }
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b rounded-t-xl ${
          isDark ? 'border-[#3e3e3e] bg-[#2c2c2c]' : 'border-[#e6e6e6] bg-[#ffffff]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="studio-option flex items-center gap-1 font-medium hover:bg-[#e5f4ff]"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#0d99ff]" />
              <span>返回画布</span>
            </button>
          )}

          <label className="studio-option flex items-center gap-1.5 font-medium hover:bg-[#e5f4ff]">
            <FileUp className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span>打开图片 / PSD</span>
            <input
              type="file"
              accept="image/*,.psd"
              multiple
              className="hidden"
              onChange={(e) => {
                handleLoadFiles(e.target.files);
                e.currentTarget.value = '';
              }}
            />
          </label>

          {lastExportedFile && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-500 text-[11px] font-medium">
              <Check className="w-3 h-3" />
              已同步：{lastExportedFile.name}
            </span>
          )}

          {statusMessage && (
            <span className="px-2.5 py-1 rounded-full bg-[#e5f4ff] text-[#007be5] text-[11px] font-medium">
              {statusMessage}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onApplyToCanvas && (
            <>
              <button
                type="button"
                disabled={!ready || busy}
                onClick={() => handleApplyToCanvas('new')}
                className="btn-tactile-primary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                放回画布
              </button>
              {canReplaceCanvasNode && (
                <button
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => handleApplyToCanvas('replace')}
                  className="studio-option text-[#007be5] font-medium hover:bg-[#e5f4ff]"
                >
                  覆盖原图
                </button>
              )}
            </>
          )}
          {onSendToFigCraft && (
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => handleSendTo('figcraft')}
              className="studio-option flex items-center gap-1 text-[#007be5] hover:bg-[#e5f4ff]"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">放回画布</span>
            </button>
          )}
          {onSendToMatting && (
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => handleSendTo('matting')}
              className="studio-option flex items-center gap-1 text-[#007be5] hover:bg-[#e5f4ff]"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">抠图</span>
            </button>
          )}
          {onSendToRestore && (
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => handleSendTo('restore')}
              className="studio-option flex items-center gap-1 text-[#007be5] hover:bg-[#e5f4ff]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">高清修复</span>
            </button>
          )}
          {onSendToMockup && (
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => handleSendTo('mockup')}
              className="studio-option flex items-center gap-1 text-[#007be5] hover:bg-[#e5f4ff]"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">3D 样机</span>
            </button>
          )}
          {onSendToCompress && (
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => handleSendTo('compress')}
              className="studio-option flex items-center gap-1 text-[#007be5] hover:bg-[#e5f4ff]"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">压缩</span>
            </button>
          )}

          {lastExportedFile && (
            <button
              type="button"
              onClick={() => {
                const url = URL.createObjectURL(lastExportedFile);
                const a = document.createElement('a');
                a.href = url;
                a.download = lastExportedFile.name;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="btn-tactile-dark px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              下载
            </button>
          )}

          <button
            type="button"
            disabled={!ready}
            onClick={() => {
              const next: CanvasUiTheme = theme === 'light' ? 'dark' : 'light';
              setTheme(next);
              setArtCraftTheme(iframeRef.current, next);
            }}
            title={theme === 'light' ? '深色' : '浅色'}
            className="studio-option flex items-center gap-1 hover:bg-[#e5f4ff]"
          >
            {theme === 'light' ? (
              <Moon className="w-3.5 h-3.5 text-[#0d99ff]" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-amber-500" />
            )}
          </button>

          {!onClose && (
            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              className="studio-option flex items-center gap-1 hover:bg-[#e5f4ff]"
            >
              {fullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 text-[#0d99ff]" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-[#0d99ff]" />
              )}
            </button>
          )}
        </div>
      </div>

      <div
        className={
          fullscreen || onClose
            ? `relative flex-1 min-h-0 rounded-b-xl overflow-hidden border ${
                isDark ? 'border-[#3e3e3e] bg-[#1e1e1e]' : 'border-[#e6e6e6] bg-[#f5f5f5]'
              }`
            : `relative w-full h-[calc(100vh-185px)] min-h-[640px] ${
                isDark ? 'bg-[#1e1e1e]' : 'bg-[#f5f5f5]'
              }`
        }
      >
        {!ready && (
          <div
            className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 text-xs ${
              isDark ? 'bg-[#1e1e1e]/95 text-[#a3a3a3]' : 'bg-[#f5f5f5]/95 text-[#6e6e6e]'
            }`}
          >
            <div className="w-6 h-6 rounded-full border-2 border-[#0d99ff] border-t-transparent animate-spin" />
            <span>正在加载 PhotoCraft…</span>
          </div>
        )}
        <iframe
          ref={iframeRef}
          src={`./photocraft/index.html?theme=${initialTheme}`}
          title="PhotoCraft"
          className="w-full h-full border-0 block"
          allow="clipboard-read; clipboard-write"
        />
      </div>
    </div>
  );
};
