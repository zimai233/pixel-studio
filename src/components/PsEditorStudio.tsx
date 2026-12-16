import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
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
  FileDown,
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
import type { CanvasApplyMode, CanvasApplyPayload } from '../types/canvas';

export interface PsEditorStudioProps {
  active?: boolean;
  externalFile?: PsEditorIncoming | null;
  externalFiles?: { files: File[]; token: number } | null;
  canReplaceCanvasNode?: boolean;
  onApplyToCanvas?: (payload: CanvasApplyPayload) => void;
  onClose?: () => void;
  onSendToMatting?: (file: File) => void;
  onSendToRestore?: (file: File) => void;
  onSendToMockup?: (file: File) => void;
  onSendToCompress?: (file: File) => void;
}

export const PsEditorStudio: React.FC<PsEditorStudioProps> = ({
  active = true,
  externalFile,
  externalFiles,
  canReplaceCanvasNode,
  onApplyToCanvas,
  onClose,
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

  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<PsEditorTheme>('light');
  const [fullscreen, setFullscreen] = useState(false);
  const [canvasInfo, setCanvasInfo] = useState<PsEditorInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const editorUrl = useMemo(
    () => buildPsEditorUrl('./ps-editor/index.html', { lang: 'zh', theme: 'light' }),
    []
  );

  const showStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
    }, 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  const applyIncoming = useCallback(
    async (incoming: PsEditorIncoming) => {
      const bridge = getPsEditorBridge(iframeRef.current);
      if (!bridge) {
        pendingIncomingRef.current = incoming;
        return;
      }
      if (incoming.token === lastHandledTokenRef.current) return;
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
    [showStatus]
  );

  const applyIncomingBatch = useCallback(
    async (batch: { files: File[]; token: number }) => {
      const bridge = getPsEditorBridge(iframeRef.current);
      if (!bridge) {
        pendingBatchRef.current = batch;
        return;
      }
      if (batch.token === lastBatchTokenRef.current || batch.files.length === 0) return;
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
            ? `已载入 ${batch.files.length} 个图像图层`
            : '已载入画布图像'
        );
      } catch (err) {
        showStatus(err instanceof Error ? err.message : '载入图层失败');
      } finally {
        setBusy(false);
      }
    },
    [showStatus]
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || event.source !== iframeWin) return;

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
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [applyIncoming, applyIncomingBatch]);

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

  const handleLoadFiles = async (files: FileList | null, mode: PsEditorLoadMode) => {
    if (!files || files.length === 0) return;
    const bridge = getPsEditorBridge(iframeRef.current);
    if (!bridge) {
      showStatus('PS 引擎仍在初始化，请稍候…');
      return;
    }
    setBusy(true);
    try {
      const list = Array.from(files);
      for (let i = 0; i < list.length; i++) {
        const effectiveMode: PsEditorLoadMode = mode === 'replace' && i === 0 ? 'replace' : 'layer';
        await bridge.loadImageFile(list[i], effectiveMode);
      }
      setCanvasInfo(bridge.getInfo());
      showStatus(mode === 'layer' ? `已叠加 ${list.length} 个图层` : '已打开图片到 PS 画布');
    } catch (err) {
      showStatus(err instanceof Error ? err.message : '导入失败');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTheme = () => {
    const next: PsEditorTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    const bridge = getPsEditorBridge(iframeRef.current);
    bridge?.setTheme(next);
  };

  const handleExportPng = async () => {
    const bridge = getPsEditorBridge(iframeRef.current);
    if (!bridge || busy) return;
    setBusy(true);
    try {
      const blob = await bridge.exportPngBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildExportFileName('ps-edited', 'png');
      a.click();
      URL.revokeObjectURL(url);
      showStatus('已导出透明合成 PNG');
    } catch (err) {
      showStatus(err instanceof Error ? err.message : '导出失败');
    } finally {
      setBusy(false);
    }
  };

  const handleSendTo = async (target: 'matting' | 'restore' | 'mockup' | 'compress') => {
    const bridge = getPsEditorBridge(iframeRef.current);
    if (!bridge || busy) return;
    setBusy(true);
    try {
      const blob = await bridge.exportPngBlob();
      const file = new File([blob], buildExportFileName('ps-edited', 'png'), { type: 'image/png' });
      if (target === 'matting') onSendToMatting?.(file);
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
    if (!onApplyToCanvas) return;
    const bridge = getPsEditorBridge(iframeRef.current);
    if (!bridge || busy) return;
    setBusy(true);
    try {
      const blob = await bridge.exportPngBlob();
      const file = new File([blob], buildExportFileName('ps-edited', 'png'), { type: 'image/png' });
      onApplyToCanvas({ file, mode, tag: 'PS 精修', title: 'PS 精修结果' });
    } catch (err) {
      showStatus(err instanceof Error ? err.message : '保存回画布失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={
        fullscreen || onClose
          ? 'fixed inset-0 z-50 bg-[#fafafe] flex flex-col p-2.5 gap-2'
          : 'flex flex-col bg-[#ffffff] border border-[#e2e3ec] rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.06)] overflow-hidden'
      }
    >
      {/* Top Integrated Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#e2e3ec] bg-[#ffffff] rounded-t-xl">
        <div className="flex flex-wrap items-center gap-1.5">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="studio-option flex items-center gap-1 font-medium text-[#202132] hover:bg-[#eeedff]"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#5952ce]" />
              <span>返回画布</span>
            </button>
          )}
          <label className="studio-option flex items-center gap-1.5 font-medium text-[#202132] hover:bg-[#eeedff]">
            <FileUp className="w-3.5 h-3.5 text-[#5952ce]" />
            <span>打开图片</span>
            <input
              type="file"
              accept="image/*,.json"
              className="hidden"
              onChange={(e) => {
                void handleLoadFiles(e.target.files, 'replace');
                e.currentTarget.value = '';
              }}
            />
          </label>

          <label className="studio-option flex items-center gap-1.5 hover:bg-[#eeedff]">
            <Layers className="w-3.5 h-3.5 text-[#5952ce]" />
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
            className="studio-option flex items-center gap-1.5 hover:bg-[#eeedff]"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-[#5952ce]" />
            <span>新建画布</span>
          </button>

          {canvasInfo && canvasInfo.width > 0 && (
            <span className="hidden xl:inline-flex items-center px-2 py-1 rounded-md bg-[#f6f6fc] border border-[#e2e3ec] text-[11px] font-mono text-[#676b82]">
              {canvasInfo.width}×{canvasInfo.height} · {canvasInfo.layerCount} 图层
            </span>
          )}

          {statusMessage && (
            <span className="px-2.5 py-1 rounded-full bg-[#eeedff] text-[#554cca] text-[11px] font-medium">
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
                  className="studio-option text-[#5952ce] font-medium hover:bg-[#eeedff]"
                >
                  覆盖原图
                </button>
              )}
            </>
          )}
          {onSendToMatting && (
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => void handleSendTo('matting')}
              title="将当前画布合成图发送到 AI 抠图"
              className="studio-option flex items-center gap-1 text-[#5952ce] hover:bg-[#eeedff]"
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
              title="将当前画布合成图发送到高清修复"
              className="studio-option flex items-center gap-1 text-[#5952ce] hover:bg-[#eeedff]"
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
              title="将当前画布合成图发送到 3D 样机"
              className="studio-option flex items-center gap-1 text-[#5952ce] hover:bg-[#eeedff]"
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
              title="将当前画布合成图发送到压缩/转换"
              className="studio-option flex items-center gap-1 text-[#5952ce] hover:bg-[#eeedff]"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">去压缩</span>
            </button>
          )}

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
            title="打开多格式导出（JPG / WebP / AVIF / GIF / TIFF / JSON 工程）"
            className="studio-option flex items-center gap-1 hover:bg-[#eeedff]"
          >
            <Save className="w-3.5 h-3.5 text-[#5952ce]" />
            <span className="hidden md:inline">更多格式</span>
          </button>

          <button
            type="button"
            disabled={!ready}
            onClick={handleToggleTheme}
            title={theme === 'light' ? '切换到专业深色界面' : '切换到浅色界面'}
            className="studio-option flex items-center gap-1 hover:bg-[#eeedff]"
          >
            {theme === 'light' ? (
              <Moon className="w-3.5 h-3.5 text-[#5952ce]" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-amber-500" />
            )}
            <span className="hidden md:inline">{theme === 'light' ? '深色' : '浅色'}</span>
          </button>

          {!onClose && (
            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              title={fullscreen ? '退出全屏 (Esc)' : '全屏精修'}
              className="studio-option flex items-center gap-1 hover:bg-[#eeedff]"
            >
              {fullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 text-[#5952ce]" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-[#5952ce]" />
              )}
              <span className="hidden md:inline">{fullscreen ? '退出' : '全屏'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Isolated miniPaint PS Engine Container */}
      <div
        className={
          fullscreen || onClose
            ? 'relative flex-1 min-h-0 rounded-b-xl overflow-hidden border border-[#e2e3ec] bg-[#fafafe]'
            : 'relative w-full h-[calc(100vh-185px)] min-h-[640px] bg-[#fafafe]'
        }
      >
        {!ready && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#fafafe]/95 text-xs text-[#676b82]">
            <div className="w-6 h-6 rounded-full border-2 border-[#5952ce] border-t-transparent animate-spin" />
            <span>正在加载开源 PS 引擎（图层 · 画笔 · 滤镜 · 魔棒 · 克隆图章）…</span>
          </div>
        )}
        <iframe
          ref={iframeRef}
          src={editorUrl}
          title="Pixel Studio PS 专业图像编辑器"
          className="w-full h-full border-0 block"
          allow="clipboard-read; clipboard-write"
        />
      </div>
    </div>
  );
};
