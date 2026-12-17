import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  FileDown,
  FilePlus2,
  FileUp,
  Layers,
  Maximize2,
  Minimize2,
  Moon,
  Save,
  Scissors,
  Smartphone,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  buildExportFileName,
  buildPsEditorUrl,
  getPsEditorBridge,
  isPsEditorReadyMessage,
  isPsEditorStateMessage,
  type PsEditorIncoming,
  type PsEditorInfo,
  type PsEditorLoadMode,
  type PsEditorTheme,
} from '../utils/psEditorBridge';
import {
  isArtCraftMessage,
  sendFileToArtCraft,
} from '../utils/artcraftBridge';
import type { CanvasApplyMode, CanvasApplyPayload } from '../types/canvas';
import type { CanvasUiTheme } from '../utils/canvasTheme';

export type PsEngineKind = 'photocraft' | 'minipaint';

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

  const [engine, setEngine] = useState<PsEngineKind>('minipaint');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<PsEditorTheme>(uiTheme);
  const [fullscreen, setFullscreen] = useState(false);
  const [canvasInfo, setCanvasInfo] = useState<PsEditorInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastExportedFile, setLastExportedFile] = useState<File | null>(null);

  const miniPaintUrl = useMemo(
    () => buildPsEditorUrl('./ps-editor/index.html', { lang: 'zh', theme: uiTheme }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const iframeSrc = engine === 'photocraft' ? './photocraft/index.html' : miniPaintUrl;

  useEffect(() => {
    setTheme(uiTheme);
    if (engine === 'minipaint' && ready) {
      getPsEditorBridge(iframeRef.current)?.setTheme(uiTheme);
    }
  }, [uiTheme, ready, engine]);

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
      if (engine === 'photocraft') {
        if (!ready) {
          pendingIncomingRef.current = incoming;
          return;
        }
        lastHandledTokenRef.current = incoming.token;
        pendingIncomingRef.current = null;
        sendFileToArtCraft(iframeRef.current, incoming.file);
        showStatus(`已导入到 PhotoCraft: ${incoming.file.name}`);
        return;
      }

      const bridge = getPsEditorBridge(iframeRef.current);
      if (!bridge) {
        pendingIncomingRef.current = incoming;
        return;
      }
      lastHandledTokenRef.current = incoming.token;
      pendingIncomingRef.current = null;
      setBusy(true);
      try {
        const size = await bridge.loadImageFile(incoming.file, incoming.mode);
        setCanvasInfo(bridge.getInfo());
        showStatus(
          incoming.mode === 'layer'
            ? `已叠加图层 (${size.width}×${size.height})`
            : `已载入图片 (${size.width}×${size.height})`
        );
      } catch (err) {
        showStatus(err instanceof Error ? err.message : '载入图片失败');
      } finally {
        setBusy(false);
      }
    },
    [engine, ready, showStatus]
  );

  const applyIncomingBatch = useCallback(
    async (batch: { files: File[]; token: number }) => {
      if (batch.token === lastBatchTokenRef.current || batch.files.length === 0) return;
      if (engine === 'photocraft') {
        if (!ready) {
          pendingBatchRef.current = batch;
          return;
        }
        lastBatchTokenRef.current = batch.token;
        pendingBatchRef.current = null;
        for (const f of batch.files) {
          sendFileToArtCraft(iframeRef.current, f);
        }
        showStatus(`已导入 ${batch.files.length} 个文件到 PhotoCraft`);
        return;
      }

      const bridge = getPsEditorBridge(iframeRef.current);
      if (!bridge) {
        pendingBatchRef.current = batch;
        return;
      }
      lastBatchTokenRef.current = batch.token;
      pendingBatchRef.current = null;
      setBusy(true);
      try {
        for (let i = 0; i < batch.files.length; i++) {
          await bridge.loadImageFile(batch.files[i], i === 0 ? 'replace' : 'layer');
        }
        setCanvasInfo(bridge.getInfo());
        showStatus(
          batch.files.length > 1
            ? `已叠加 ${batch.files.length} 个图像图层`
            : '已载入画布图像'
        );
      } catch (err) {
        showStatus(err instanceof Error ? err.message : '载入图层失败');
      } finally {
        setBusy(false);
      }
    },
    [engine, ready, showStatus]
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || event.source !== iframeWin) return;

      if (engine === 'photocraft' && isArtCraftMessage(event.data, 'photocraft')) {
        if (event.data.type === 'artcraft:ready') {
          setReady(true);
          if (pendingIncomingRef.current) {
            void applyIncoming(pendingIncomingRef.current);
          } else if (pendingBatchRef.current) {
            void applyIncomingBatch(pendingBatchRef.current);
          }
        } else if (event.data.type === 'artcraft:exported') {
          setLastExportedFile(event.data.file);
          showStatus(`已同步导出: ${event.data.filename}`);
        } else if (event.data.type === 'artcraft:error') {
          showStatus(event.data.message);
        }
        return;
      }

      if (engine === 'minipaint') {
        if (isPsEditorReadyMessage(event.data)) {
          setReady(true);
          setCanvasInfo(event.data.info);
          if (pendingIncomingRef.current) {
            void applyIncoming(pendingIncomingRef.current);
          } else if (pendingBatchRef.current) {
            void applyIncomingBatch(pendingBatchRef.current);
          }
        } else if (isPsEditorStateMessage(event.data)) {
          setCanvasInfo(event.data.info);
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [engine, applyIncoming, applyIncomingBatch, showStatus]);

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

  const handleSwitchEngine = (next: PsEngineKind) => {
    if (next === engine) return;
    setReady(false);
    setCanvasInfo(null);
    setLastExportedFile(null);
    setEngine(next);
  };

  const handleLoadFiles = async (files: FileList | null, mode: PsEditorLoadMode) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    if (engine === 'photocraft') {
      if (!ready) {
        showStatus('PhotoCraft 初始化中…');
        return;
      }
      for (const f of list) {
        sendFileToArtCraft(iframeRef.current, f);
      }
      showStatus(`已导入 ${list.length} 个文件`);
      return;
    }

    const bridge = getPsEditorBridge(iframeRef.current);
    if (!bridge) {
      showStatus('初始化中…');
      return;
    }
    setBusy(true);
    try {
      for (let i = 0; i < list.length; i++) {
        const effectiveMode: PsEditorLoadMode = mode === 'replace' && i === 0 ? 'replace' : 'layer';
        await bridge.loadImageFile(list[i], effectiveMode);
      }
      setCanvasInfo(bridge.getInfo());
      showStatus(mode === 'layer' ? `已叠加 ${list.length} 个图层` : '已打开图片');
    } catch (err) {
      showStatus(err instanceof Error ? err.message : '导入失败');
    } finally {
      setBusy(false);
    }
  };

  const handleCommand = (key: 'undo' | 'redo' | 'fit' | 'resize' | 'rotate' | 'brightness' | 'sharpen' | 'project') => {
    const bridge = getPsEditorBridge(iframeRef.current);
    if (!bridge || !ready) return;
    try {
      const json = bridge.command(key);
      if (key === 'project' && json) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        link.download = buildExportFileName('ps-project', 'json');
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        showStatus('已保存分层工程，可通过「打开」继续编辑');
      }
    } catch {
      showStatus('操作失败，请检查当前图层');
    }
  };

  const handleToggleTheme = () => {
    const next: PsEditorTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    if (engine === 'minipaint') {
      getPsEditorBridge(iframeRef.current)?.setTheme(next);
    }
  };

  const resolveOutputFile = async (): Promise<File | null> => {
    if (engine === 'photocraft') {
      if (lastExportedFile) return lastExportedFile;
      showStatus('请先在 PhotoCraft 菜单导出图片（File → Export），将自动同步到这里');
      return null;
    }
    const bridge = getPsEditorBridge(iframeRef.current);
    if (!bridge) return null;
    const blob = await bridge.exportPngBlob();
    return new File([blob], buildExportFileName('ps-edited', 'png'), { type: 'image/png' });
  };

  const handleExportPng = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const file = await resolveOutputFile();
      if (!file) return;
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
      showStatus('已导出 PNG');
    } catch (err) {
      showStatus(err instanceof Error ? err.message : '导出失败');
    } finally {
      setBusy(false);
    }
  };

  const handleSendTo = async (target: 'figcraft' | 'matting' | 'restore' | 'mockup' | 'compress') => {
    if (busy) return;
    setBusy(true);
    try {
      const file = await resolveOutputFile();
      if (!file) return;
      if (target === 'figcraft') onSendToFigCraft?.(file);
      else if (target === 'matting') onSendToMatting?.(file);
      else if (target === 'restore') onSendToRestore?.(file);
      else if (target === 'mockup') onSendToMockup?.(file);
      else onSendToCompress?.(file);
    } catch (err) {
      showStatus(err instanceof Error ? err.message : '发送失败');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyToCanvas = async (mode: CanvasApplyMode) => {
    if (!onApplyToCanvas || busy) return;
    setBusy(true);
    try {
      const file = await resolveOutputFile();
      if (!file) return;
      onApplyToCanvas({ file, mode, tag: 'PhotoCraft', title: file.name.replace(/\.[^.]+$/, '') || 'PS 精修' });
    } catch (err) {
      showStatus(err instanceof Error ? err.message : '放回画布失败');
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
      {/* Top Integrated Bar */}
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

          {/* Engine switcher: Instant Standard PS (default) vs PhotoCraft WASM */}
          <div
            className={`inline-flex items-center p-0.5 rounded-lg border text-[11px] ${
              isDark ? 'bg-[#383838] border-[#4a4a4a]' : 'bg-[#f5f5f5] border-[#e6e6e6]'
            }`}
          >
            <button
              type="button"
              onClick={() => handleSwitchEngine('minipaint')}
              className={`px-2 py-1 rounded-[6px] font-medium transition ${
                engine === 'minipaint'
                  ? 'bg-[#0d99ff] text-white'
                  : isDark
                    ? 'text-[#d4d4d4] hover:text-white'
                    : 'text-[#444444] hover:text-[#1e1e1e]'
              }`}
            >
              标准 PS (秒开)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchEngine('photocraft')}
              className={`px-2 py-1 rounded-[6px] font-medium transition ${
                engine === 'photocraft'
                  ? 'bg-[#0d99ff] text-white'
                  : isDark
                    ? 'text-[#d4d4d4] hover:text-white'
                    : 'text-[#444444] hover:text-[#1e1e1e]'
              }`}
            >
              PhotoCraft (PSD)
            </button>
          </div>

          <label className="studio-option flex items-center gap-1.5 font-medium hover:bg-[#e5f4ff]">
            <FileUp className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span>{engine === 'photocraft' ? '打开图片 / PSD' : '打开图片'}</span>
            <input
              type="file"
              accept={engine === 'photocraft' ? 'image/*,.psd' : 'image/*,.json'}
              className="hidden"
              onChange={(e) => {
                void handleLoadFiles(e.target.files, 'replace');
                e.currentTarget.value = '';
              }}
            />
          </label>

          {engine === 'minipaint' && (
            <>
              <label className="studio-option flex items-center gap-1.5 hover:bg-[#e5f4ff]">
                <Layers className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>叠加图层</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleLoadFiles(e.target.files, 'layer');
                    e.currentTarget.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                disabled={!ready}
                onClick={() => getPsEditorBridge(iframeRef.current)?.openNewDialog()}
                className="studio-option flex items-center gap-1.5 hover:bg-[#e5f4ff]"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>新建画布</span>
              </button>
            </>
          )}

          {engine === 'photocraft' && lastExportedFile && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-500 text-[11px] font-medium">
              <Check className="w-3 h-3" />
              已就绪: {lastExportedFile.name}
            </span>
          )}

          {engine === 'minipaint' && canvasInfo && canvasInfo.width > 0 && (
            <span className="hidden xl:inline-flex items-center px-2 py-1 rounded-md bg-[#f5f5f5] border border-[#e6e6e6] text-[11px] font-mono text-[#6e6e6e]">
              {canvasInfo.width}×{canvasInfo.height} · {canvasInfo.layerCount} 图层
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
                onClick={() => void handleApplyToCanvas('new')}
                className="btn-tactile-primary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                放回画布
              </button>
              {canReplaceCanvasNode && (
                <button
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => void handleApplyToCanvas('replace')}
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
              onClick={() => void handleSendTo('figcraft')}
              className="studio-option flex items-center gap-1 text-[#007be5] hover:bg-[#e5f4ff]"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">送入 FigCraft</span>
            </button>
          )}
          {onSendToMatting && (
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => void handleSendTo('matting')}
              className="studio-option flex items-center gap-1 text-[#007be5] hover:bg-[#e5f4ff]"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">去抠图</span>
            </button>
          )}
          {onSendToRestore && (
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => void handleSendTo('restore')}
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
              onClick={() => void handleSendTo('mockup')}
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
              onClick={() => void handleSendTo('compress')}
              className="studio-option flex items-center gap-1 text-[#007be5] hover:bg-[#e5f4ff]"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">去压缩</span>
            </button>
          )}

          {engine === 'minipaint' && (
            <>
              <button
                type="button"
                disabled={!ready || busy}
                onClick={() => void handleExportPng()}
                className="btn-tactile-dark px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                导出 PNG
              </button>
              <button
                type="button"
                disabled={!ready}
                onClick={() => getPsEditorBridge(iframeRef.current)?.triggerSaveDialog()}
                className="studio-option flex items-center gap-1 hover:bg-[#e5f4ff]"
              >
                <Save className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span className="hidden md:inline">更多格式</span>
              </button>
            </>
          )}

          <button
            type="button"
            disabled={!ready}
            onClick={handleToggleTheme}
            title={theme === 'light' ? '深色' : '浅色'}
            className="studio-option flex items-center gap-1 hover:bg-[#e5f4ff]"
          >
            {theme === 'light' ? (
              <Moon className="w-3.5 h-3.5 text-[#0d99ff]" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-amber-500" />
            )}
            <span className="hidden md:inline">{theme === 'light' ? '深色' : '浅色'}</span>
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
              <span className="hidden md:inline">{fullscreen ? '退出' : '全屏'}</span>
            </button>
          )}
        </div>
      </div>

      {engine === 'minipaint' && (
        <div className="ps-actions" aria-label="快捷工具">
          {([['撤销', 'undo'], ['重做', 'redo'], ['适配画布', 'fit'], ['尺寸', 'resize'], ['旋转', 'rotate'], ['亮度', 'brightness'], ['锐化', 'sharpen'], ['保存工程', 'project']] as const).map(([label, key]) => (
            <button key={key} type="button" disabled={!ready} onClick={() => handleCommand(key)}>
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Isolated PS Engine Container */}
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
            <span>{engine === 'photocraft' ? '正在加载 PhotoCraft (WASM)…' : '正在加载 PS 编辑器…'}</span>
          </div>
        )}
        <iframe
          key={engine}
          ref={iframeRef}
          src={iframeSrc}
          title="PS 编辑器"
          className="w-full h-full border-0 block"
          allow="clipboard-read; clipboard-write"
        />
      </div>
    </div>
  );
};
