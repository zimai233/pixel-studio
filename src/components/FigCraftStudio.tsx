import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  FileUp,
  ImagePlus,
  Paintbrush,
  Scissors,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { isArtCraftMessage, sendFileToArtCraft } from '../utils/artcraftBridge';
import type { CanvasUiTheme } from '../utils/canvasTheme';

export interface FigCraftStudioProps {
  uiTheme: CanvasUiTheme;
  incomingFile?: { file: File; token: number } | null;
  onClose?: () => void;
  onOpenAiGenerate?: () => void;
  onSendToCanvas?: (file: File) => void;
  onSendToPs?: (file: File) => void;
  onSendToMockup?: (file?: File) => void;
  onSendToMatting?: (file: File) => void;
}

export const FigCraftStudio: React.FC<FigCraftStudioProps> = ({
  uiTheme,
  incomingFile,
  onClose,
  onOpenAiGenerate,
  onSendToCanvas,
  onSendToPs,
  onSendToMockup,
  onSendToMatting,
}) => {
  const isDark = uiTheme === 'dark';
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastTokenRef = useRef<number>(0);
  const pendingFileRef = useRef<{ file: File; token: number } | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const [ready, setReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastExportedFile, setLastExportedFile] = useState<File | null>(null);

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

  const injectFile = useCallback(
    (payload: { file: File; token: number }) => {
      if (payload.token === lastTokenRef.current) return;
      if (!ready) {
        pendingFileRef.current = payload;
        return;
      }
      lastTokenRef.current = payload.token;
      pendingFileRef.current = null;
      sendFileToArtCraft(iframeRef.current, payload.file);
      showStatus(`已导入到 FigCraft: ${payload.file.name}`);
    },
    [ready, showStatus]
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || event.source !== iframeWin) return;
      if (!isArtCraftMessage(event.data, 'figcraft')) return;

      if (event.data.type === 'artcraft:ready') {
        setReady(true);
        if (pendingFileRef.current) {
          injectFile(pendingFileRef.current);
        }
      } else if (event.data.type === 'artcraft:exported') {
        setLastExportedFile(event.data.file);
        showStatus(`已捕获导出: ${event.data.filename}`);
      } else if (event.data.type === 'artcraft:error') {
        showStatus(event.data.message);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [injectFile, showStatus]);

  useEffect(() => {
    if (!incomingFile) return;
    injectFile(incomingFile);
  }, [incomingFile, injectFile]);

  const handleUploadFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!ready) {
      showStatus('FigCraft 初始化中…');
      return;
    }
    const list = Array.from(files);
    for (const f of list) {
      sendFileToArtCraft(iframeRef.current, f);
    }
    showStatus(`已导入 ${list.length} 个文件`);
  };

  const requireExported = (cb?: (file: File) => void) => {
    if (!cb) return;
    if (lastExportedFile) {
      cb(lastExportedFile);
    } else {
      showStatus('请先在 FigCraft 中导出 PNG/SVG，将自动同步到此工作台');
    }
  };

  return (
    <div
      className={`fixed inset-0 z-40 flex flex-col p-2.5 gap-2 ${
        isDark ? 'canvas-dark bg-[#1e1e1e] text-[#f5f5f5]' : 'bg-[#f5f5f5] text-[#1e1e1e]'
      }`}
    >
      {/* Integrated Top Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border rounded-xl ${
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
              <span>AI 无限画布</span>
            </button>
          )}

          <span className="px-2.5 py-1 rounded-lg bg-[#0d99ff]/12 text-[#0d99ff] text-[11px] font-semibold">
            FigCraft (Figma 引擎)
          </span>

          <label className="studio-option flex items-center gap-1.5 font-medium hover:bg-[#e5f4ff]">
            <FileUp className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span>导入图片 / SVG / .fig</span>
            <input
              type="file"
              accept="image/*,.svg,.fig,.json"
              multiple
              className="hidden"
              onChange={(e) => {
                handleUploadFiles(e.target.files);
                e.currentTarget.value = '';
              }}
            />
          </label>

          {onOpenAiGenerate && (
            <button
              type="button"
              onClick={onOpenAiGenerate}
              className="btn-tactile-primary px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI 生图</span>
            </button>
          )}

          {lastExportedFile && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-500 text-[11px] font-medium">
              <Check className="w-3 h-3" />
              已同步: {lastExportedFile.name}
            </span>
          )}

          {statusMessage && (
            <span className="px-2.5 py-1 rounded-full bg-[#e5f4ff] text-[#007be5] text-[11px] font-medium">
              {statusMessage}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onSendToCanvas && (
            <button
              type="button"
              disabled={!ready}
              onClick={() => requireExported(onSendToCanvas)}
              className="studio-option flex items-center gap-1 text-[#0d99ff] font-medium hover:bg-[#e5f4ff]"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>放入 AI 画布</span>
            </button>
          )}
          {onSendToPs && (
            <button
              type="button"
              disabled={!ready}
              onClick={() => requireExported(onSendToPs)}
              className="studio-option flex items-center gap-1 text-[#0d99ff] hover:bg-[#e5f4ff]"
            >
              <Paintbrush className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">PhotoCraft 修图</span>
            </button>
          )}
          {onSendToMatting && (
            <button
              type="button"
              disabled={!ready}
              onClick={() => requireExported(onSendToMatting)}
              className="studio-option flex items-center gap-1 text-[#0d99ff] hover:bg-[#e5f4ff]"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AI 抠图</span>
            </button>
          )}
          {onSendToMockup && (
            <button
              type="button"
              disabled={!ready}
              onClick={() => onSendToMockup(lastExportedFile ?? undefined)}
              className="px-2.5 py-1.5 rounded-lg bg-[#0d99ff] hover:bg-[#007be5] text-white text-xs font-semibold flex items-center gap-1"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>3D 样机</span>
            </button>
          )}
        </div>
      </div>

      {/* FigCraft WASM Canvas */}
      <div
        className={`relative flex-1 min-h-0 rounded-xl overflow-hidden border ${
          isDark ? 'border-[#3e3e3e] bg-[#2c2c2c]' : 'border-[#e6e6e6] bg-[#f5f5f5]'
        }`}
      >
        {!ready && (
          <div
            className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 text-xs ${
              isDark ? 'bg-[#1e1e1e]/95 text-[#a3a3a3]' : 'bg-[#f5f5f5]/95 text-[#6e6e6e]'
            }`}
          >
            <div className="w-6 h-6 rounded-full border-2 border-[#0d99ff] border-t-transparent animate-spin" />
            <span>正在加载 FigCraft (WASM)…</span>
          </div>
        )}
        <iframe
          ref={iframeRef}
          src="./figcraft/index.html"
          title="FigCraft"
          className="w-full h-full border-0 block"
          allow="clipboard-read; clipboard-write"
        />
      </div>
    </div>
  );
};
