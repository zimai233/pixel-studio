import React, { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Check,
  Crop,
  Download,
  FileDown,
  FlipHorizontal,
  FlipVertical,
  Grid2x2,
  Palette,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  WandSparkles,
  X,
} from 'lucide-react';
import { aiMattingClient } from '../services/aiMattingClient';
import { codecClient } from '../services/codecClient';
import { buildRefinedRGBA } from '../utils/maskAlgorithms';
import { solidMatte } from '../utils/solidMatte';
import {
  QUICK_CROP_RATIOS,
  decodeFileToRgba,
  exportIconBundleZip,
  extractPaletteHex,
  formatBytesCompact,
  renderCollageImage,
  renderQuickTransform,
  type QuickCollageLayout,
  type QuickCropRatioId,
} from '../utils/quickImageOps';
import type { CanvasUiTheme } from '../utils/canvasTheme';
import type { CompressFormat, ModelProgress } from '../types/studio';
import type { CanvasApplyMode, CanvasApplyPayload } from '../types/canvas';
import type {
  AiGenerationMode,
  AiImageGenerateResult,
  AiImageProviderConfig,
} from '../services/aiImageGenerator';
import { AiGenerateModal } from './AiGenerateModal';
import { AiSettingsModal } from './AiSettingsModal';

export interface InlineTargetNode {
  id: string;
  title: string;
  file: File;
  url: string;
  naturalWidth: number;
  naturalHeight: number;
}

export type InlinePanelState =
  | { kind: 'matting'; node: InlineTargetNode }
  | { kind: 'restore'; node: InlineTargetNode }
  | { kind: 'compress'; nodes: InlineTargetNode[] }
  | { kind: 'quick'; node: InlineTargetNode }
  | { kind: 'collage'; nodes: InlineTargetNode[] }
  | { kind: 'ai'; mode: AiGenerationMode; node: InlineTargetNode | null }
  | { kind: 'ai-settings'; returnToAi?: { mode: AiGenerationMode; node: InlineTargetNode | null } };

export interface CanvasInlineToolPanelProps {
  panel: InlinePanelState;
  uiTheme: CanvasUiTheme;
  aiConfig: AiImageProviderConfig;
  embedded?: boolean;
  onSaveAiConfig: (next: AiImageProviderConfig) => void;
  onSwitchPanel: (next: InlinePanelState | null) => void;
  onApplyToCanvas: (sourceNodeId: string | null, payload: CanvasApplyPayload) => void;
  onAiGenerated: (
    result: AiImageGenerateResult,
    meta: { mode: AiGenerationMode; prompt: string },
    sourceNodeId: string | null
  ) => void;
}

const MATTING_BG_PRESETS = [
  { id: 'transparent', label: '透明', hex: 'transparent' },
  { id: 'white', label: '纯白', hex: '#ffffff' },
  { id: 'black', label: '纯黑', hex: '#181614' },
  { id: 'blue', label: '证件蓝', hex: '#438edb' },
  { id: 'red', label: '证件红', hex: '#d9363e' },
];

export const CanvasInlineToolPanel: React.FC<CanvasInlineToolPanelProps> = ({
  panel,
  uiTheme,
  aiConfig,
  embedded = false,
  onSaveAiConfig,
  onSwitchPanel,
  onApplyToCanvas,
  onAiGenerated,
}) => {
  const isDark = uiTheme === 'dark';
  const cardCls = isDark
    ? 'bg-[#1a1c29]/96 border-[#2f334a] text-[#eef0ff] shadow-[0_18px_48px_-12px_rgba(0,0,0,0.6)] canvas-dark'
    : 'bg-[#ffffff]/96 border-[#dcdde9] text-[#202132] shadow-[0_18px_48px_-14px_rgba(24,24,48,0.28)]';
  const subTextCls = isDark ? 'text-[#9aa0bc]' : 'text-[#676b82]';
  const dividerCls = isDark ? 'border-[#2b2f45]' : 'border-[#e6e7f0]';
  const surfaceCls = isDark
    ? 'bg-[#222536] border-[#323750] text-[#e8eaff]'
    : 'bg-[#f7f7fc] border-[#e2e3ec] text-[#202132]';

  // --- Matting state ---
  const [matteEngine, setMatteEngine] = useState<'ai' | 'solid'>('ai');
  const [matteTolerance, setMatteTolerance] = useState(30);
  const [matteFeather, setMatteFeather] = useState(1);
  const [matteBg, setMatteBg] = useState('transparent');
  const [matteApplyMode, setMatteApplyMode] = useState<CanvasApplyMode>('new');
  const [matteProgress, setMatteProgress] = useState<ModelProgress>({ status: 'idle', message: '' });

  // --- Restore state ---
  const [restoreMode, setRestoreMode] = useState<'quick' | '2x' | '4x' | 'ai'>('quick');
  const [restoreSharp, setRestoreSharp] = useState(55);
  const [restoreNoise, setRestoreNoise] = useState(32);
  const [restoreApplyMode, setRestoreApplyMode] = useState<CanvasApplyMode>('new');
  const [restoreProgress, setRestoreProgress] = useState<number | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const restoreWorkerRef = useRef<Worker | null>(null);

  // --- Compress state ---
  const [compressFormat, setCompressFormat] = useState<CompressFormat>('webp');
  const [compressQuality, setCompressQuality] = useState(80);
  const [compressMaxWidth, setCompressMaxWidth] = useState(0);
  const [compressBusy, setCompressBusy] = useState(false);
  const [compressError, setCompressError] = useState('');
  const [compressResults, setCompressResults] = useState<
    Array<{ id: string; name: string; origSize: number; outFile: File; outSize: number }>
  >([]);

  // --- Quick edit state ---
  const [quickRotation, setQuickRotation] = useState(0);
  const [quickFlipH, setQuickFlipH] = useState(false);
  const [quickFlipV, setQuickFlipV] = useState(false);
  const [quickCropRatio, setQuickCropRatio] = useState<QuickCropRatioId>('original');
  const [quickRadiusPct, setQuickRadiusPct] = useState(0);
  const [quickWatermark, setQuickWatermark] = useState('');
  const [quickWatermarkOpacity, setQuickWatermarkOpacity] = useState(0.35);
  const [quickPalette, setQuickPalette] = useState<string[]>([]);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);

  // --- Collage state ---
  const [collageLayout, setCollageLayout] = useState<QuickCollageLayout>('grid2');
  const [collageGap, setCollageGap] = useState(12);
  const [collageBg, setCollageBg] = useState('#ffffff');
  const [collageBusy, setCollageBusy] = useState(false);

  const nodeIdKey =
    'node' in panel && panel.node
      ? panel.node.id
      : 'nodes' in panel
        ? panel.nodes.map((n) => n.id).join(',')
        : '';

  useEffect(() => {
    setMatteProgress({ status: 'idle', message: '' });
    setRestoreError('');
    setRestoreProgress(null);
    restoreWorkerRef.current?.terminate();
    restoreWorkerRef.current = null;
    setCompressError('');
    setCompressResults([]);
    setQuickRotation(0);
    setQuickFlipH(false);
    setQuickFlipV(false);
    setQuickCropRatio('original');
    setQuickRadiusPct(0);
    setQuickWatermark('');
    if (panel.kind === 'quick') {
      void extractPaletteHex(panel.node.file).then(setQuickPalette).catch(() => setQuickPalette([]));
    }
    return () => {
      restoreWorkerRef.current?.terminate();
      restoreWorkerRef.current = null;
    };
  }, [panel.kind, nodeIdKey]);

  const handleRunMatting = async () => {
    if (panel.kind !== 'matting') return;
    setMatteProgress({ status: 'running', message: '正在准备图像…' });
    try {
      const { rgba, width, height } = await decodeFileToRgba(panel.node.file, 2048, false);
      const mask =
        matteEngine === 'solid'
          ? solidMatte(rgba, width, height, matteTolerance)
          : await aiMattingClient.runAutoMatte(rgba, width, height, setMatteProgress);

      const refined = buildRefinedRGBA(rgba, mask, width, height, {
        morphRadius: 0,
        guidedFilterRadius: 2,
        featherRadius: matteFeather,
        decontaminate: 0.45,
      });

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      if (matteBg !== 'transparent') {
        ctx.fillStyle = matteBg;
        ctx.fillRect(0, 0, width, height);
      }
      const cut = document.createElement('canvas');
      cut.width = width;
      cut.height = height;
      cut.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(refined.rgba), width, height), 0, 0);
      ctx.drawImage(cut, 0, 0);

      const blob = await new Promise<Blob>((res, rej) =>
        canvas.toBlob((b) => (b ? res(b) : rej(new Error('导出抠图失败'))), 'image/png')
      );
      const outFile = new File([blob], `${panel.node.title}-cutout.png`, { type: 'image/png' });
      setMatteProgress({ status: 'ready', message: '抠图完成' });
      onApplyToCanvas(panel.node.id, {
        file: outFile,
        mode: matteApplyMode,
        tag: 'AI 抠图',
        title: `${panel.node.title} · 抠图`,
      });
    } catch (err) {
      setMatteProgress({
        status: 'error',
        message: err instanceof Error ? err.message : '抠图失败',
      });
    }
  };

  const handleRunRestore = () => {
    if (panel.kind !== 'restore') return;
    if (restoreProgress !== null) {
      restoreWorkerRef.current?.terminate();
      restoreWorkerRef.current = null;
      setRestoreProgress(null);
      return;
    }
    const scale = restoreMode === 'quick' ? 1 : restoreMode === '4x' ? 4 : 2;
    const outW = panel.node.naturalWidth * scale;
    const outH = panel.node.naturalHeight * scale;
    if (outW * outH > 16e6 || Math.max(outW, outH) > 8192) {
      setRestoreError('输出超过 1600 万像素或单边 8192 px 上限，请选择更低倍率。');
      return;
    }
    setRestoreError('');
    setRestoreProgress(1);
    const worker = new Worker(new URL('../workers/restoreWorker.ts', import.meta.url), {
      type: 'module',
    });
    restoreWorkerRef.current = worker;
    worker.onmessage = ({ data }) => {
      if (restoreWorkerRef.current !== worker) return;
      if (data.progress) {
        setRestoreProgress(data.progress);
        return;
      }
      worker.terminate();
      restoreWorkerRef.current = null;
      setRestoreProgress(null);
      if (data.error) {
        setRestoreError(String(data.error));
        return;
      }
      const outFile = new File([data.blob], `${panel.node.title}-HD.png`, { type: 'image/png' });
      onApplyToCanvas(panel.node.id, {
        file: outFile,
        mode: restoreApplyMode,
        tag: '高清修复',
        title: `${panel.node.title} · 高清`,
      });
    };
    worker.onerror = () => {
      worker.terminate();
      restoreWorkerRef.current = null;
      setRestoreProgress(null);
      setRestoreError('修复引擎启动失败，请重试');
    };
    worker.postMessage({
      file: panel.node.file,
      scale,
      ai: restoreMode === 'ai',
      sharp: restoreSharp,
      noise: restoreNoise,
    });
  };

  const handleRunCompress = async () => {
    if (panel.kind !== 'compress' || compressBusy) return;
    setCompressBusy(true);
    setCompressError('');
    try {
      const next: typeof compressResults = [];
      for (const n of panel.nodes) {
        const { rgba, width, height } = await decodeFileToRgba(
          n.file,
          compressMaxWidth,
          compressFormat === 'jpeg'
        );
        const blob = await codecClient.encodeImage(
          rgba,
          width,
          height,
          compressFormat,
          compressQuality
        );
        const ext = compressFormat === 'jpeg' ? 'jpg' : compressFormat;
        const outFile = new File([blob], `${n.title}.${ext}`, {
          type: blob.type || `image/${compressFormat}`,
        });
        next.push({
          id: n.id,
          name: outFile.name,
          origSize: n.file.size,
          outFile,
          outSize: blob.size,
        });
      }
      setCompressResults(next);
    } catch (err) {
      setCompressError(err instanceof Error ? err.message : '压缩编码失败');
    } finally {
      setCompressBusy(false);
    }
  };

  const handleDownloadCompressed = async () => {
    if (compressResults.length === 0) return;
    if (compressResults.length === 1) {
      const url = URL.createObjectURL(compressResults[0].outFile);
      const a = document.createElement('a');
      a.href = url;
      a.download = compressResults[0].name;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const zip = new JSZip();
    compressResults.forEach((r, idx) => zip.file(`${idx + 1}-${r.name}`, r.outFile));
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `compressed-batch-${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApplyQuick = async (mode: CanvasApplyMode) => {
    if (panel.kind !== 'quick' || quickBusy) return;
    setQuickBusy(true);
    try {
      const file = await renderQuickTransform(panel.node.file, {
        rotation: quickRotation,
        flipH: quickFlipH,
        flipV: quickFlipV,
        cropRatio: quickCropRatio,
        cornerRadiusPct: quickRadiusPct,
        watermarkText: quickWatermark,
        watermarkOpacity: quickWatermarkOpacity,
      });
      onApplyToCanvas(panel.node.id, {
        file,
        mode,
        tag: '快捷精修',
        title: mode === 'replace' ? panel.node.title : `${panel.node.title} · 精修`,
      });
    } finally {
      setQuickBusy(false);
    }
  };

  const handleExportIcons = async () => {
    if (panel.kind !== 'quick' || quickBusy) return;
    setQuickBusy(true);
    try {
      const blob = await exportIconBundleZip(panel.node.file, quickRadiusPct);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `icons-bundle-${Date.now()}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setQuickBusy(false);
    }
  };

  const handleApplyCollage = async () => {
    if (panel.kind !== 'collage' || collageBusy) return;
    setCollageBusy(true);
    try {
      const file = await renderCollageImage(
        panel.nodes.map((n) => n.file),
        { layout: collageLayout, gap: collageGap, bg: collageBg }
      );
      onApplyToCanvas(null, {
        file,
        mode: 'new',
        tag: '多图拼接',
        title: `多图拼接 (${panel.nodes.length})`,
      });
    } finally {
      setCollageBusy(false);
    }
  };

  const headerMeta: Record<InlinePanelState['kind'], { title: string; icon: React.ReactNode }> = {
    matting: { title: '悬浮 AI 抠图', icon: <Scissors className="w-4 h-4 text-[#5952ce]" /> },
    restore: { title: '悬浮高清修复', icon: <Sparkles className="w-4 h-4 text-[#5952ce]" /> },
    compress: { title: '悬浮压缩 / 转换', icon: <FileDown className="w-4 h-4 text-[#5952ce]" /> },
    quick: { title: '悬浮快捷编辑', icon: <SlidersHorizontal className="w-4 h-4 text-[#5952ce]" /> },
    collage: { title: '多图拼接排版', icon: <Grid2x2 className="w-4 h-4 text-[#5952ce]" /> },
    ai: {
      title: panel.kind === 'ai' && panel.mode === 'img2img' ? 'AI 图生图衍生' : 'AI 文生图',
      icon: <WandSparkles className="w-4 h-4 text-[#5952ce]" />,
    },
    'ai-settings': { title: 'AI 生图接口配置', icon: <Palette className="w-4 h-4 text-[#5952ce]" /> },
  };

  const { title, icon } = headerMeta[panel.kind];

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={
        embedded
          ? `nodrag nopan w-full flex-1 min-h-0 flex flex-col overflow-hidden text-xs ${isDark ? 'text-[#eef0ff] canvas-dark' : 'text-[#202132]'}`
          : `nodrag nopan w-[336px] sm:w-[356px] max-h-[calc(100vh-148px)] flex flex-col rounded-2xl border backdrop-blur-md overflow-hidden text-xs ${cardCls}`
      }
    >
      {!embedded && (
        <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${dividerCls}`}>
          <div className="flex items-center gap-2 min-w-0">
            {icon}
            <span className="font-semibold text-[13px] truncate">{title}</span>
          </div>
          <button
            type="button"
            aria-label="关闭悬浮工具栏"
            onClick={() => onSwitchPanel(null)}
            className={`p-1 rounded-lg transition ${isDark ? 'hover:bg-[#2a2e45] text-[#a7adc9]' : 'hover:bg-[#eeedff] text-[#676b82]'}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className={embedded ? 'p-3 space-y-3 overflow-y-auto flex-1 min-h-0' : 'p-3.5 space-y-3.5 overflow-y-auto'}>
        {/* Target thumbnail */}
        {'node' in panel && panel.node && (
          <div className={`flex items-center gap-2.5 p-2 rounded-xl border ${surfaceCls}`}>
            <img
              src={panel.node.url}
              alt={panel.node.title}
              className="w-10 h-10 rounded-lg object-contain shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium truncate">{panel.node.title}</p>
              <p className={`text-[10px] font-mono ${subTextCls}`}>
                {panel.node.naturalWidth}×{panel.node.naturalHeight} · {formatBytesCompact(panel.node.file.size)}
              </p>
            </div>
          </div>
        )}

        {/* 1. MATTING */}
        {panel.kind === 'matting' && (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'ai', label: 'AI 自动抠图' },
                  { id: 'solid', label: '纯色去底' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMatteEngine(opt.id)}
                  className={`py-1.5 rounded-lg border font-medium transition ${
                    matteEngine === opt.id ? 'bg-[#635bdf] border-[#635bdf] text-white' : surfaceCls
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {matteEngine === 'solid' && (
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>去底容差</span>
                  <span className="font-mono">{matteTolerance}</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={matteTolerance}
                  onChange={(e) => setMatteTolerance(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            )}

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span>边缘羽化</span>
                <span className="font-mono">{matteFeather} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={5}
                step={0.5}
                value={matteFeather}
                onChange={(e) => setMatteFeather(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div>
              <span className={`block text-[11px] mb-1.5 ${subTextCls}`}>导出底色</span>
              <div className="grid grid-cols-5 gap-1">
                {MATTING_BG_PRESETS.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setMatteBg(bg.hex)}
                    className={`py-1 rounded-md border text-[10px] font-medium transition ${
                      matteBg === bg.hex ? 'border-[#635bdf] bg-[#635bdf] text-white' : surfaceCls
                    }`}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'new', label: '生成新图放画布' },
                  { id: 'replace', label: '替换原图' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMatteApplyMode(m.id)}
                  className={`py-1.5 rounded-lg border text-[11px] transition ${
                    matteApplyMode === m.id ? 'border-[#635bdf] bg-[#eeedff] text-[#554cca] font-semibold' : surfaceCls
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {matteProgress.message && (
              <p
                className={`text-[11px] px-2.5 py-1.5 rounded-lg ${
                  matteProgress.status === 'error'
                    ? 'bg-rose-500/15 text-rose-500'
                    : 'bg-[#635bdf]/12 text-[#746cf7]'
                }`}
              >
                {matteProgress.message}
                {typeof matteProgress.progress === 'number' ? ` (${matteProgress.progress}%)` : ''}
              </p>
            )}

            <button
              type="button"
              disabled={matteProgress.status === 'running' || matteProgress.status === 'loading'}
              onClick={() => void handleRunMatting()}
              className="btn-tactile-primary w-full py-2.5 rounded-xl font-semibold"
            >
              {matteProgress.status === 'running' || matteProgress.status === 'loading'
                ? '正在抠图处理…'
                : '执行抠图并应用到画布'}
            </button>
          </>
        )}

        {/* 2. RESTORE */}
        {panel.kind === 'restore' && (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              {Object.entries({
                quick: '原尺寸增强',
                '2x': '快速放大 2×',
                '4x': '快速放大 4×',
                ai: 'AI 超分 2×',
              }).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setRestoreMode(k as typeof restoreMode)}
                  className={`py-1.5 rounded-lg border font-medium transition ${
                    restoreMode === k ? 'bg-[#635bdf] border-[#635bdf] text-white' : surfaceCls
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>细节锐化</span>
                  <span className="font-mono">{restoreSharp}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={restoreSharp}
                  onChange={(e) => setRestoreSharp(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>降噪强度</span>
                  <span className="font-mono">{restoreNoise}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={restoreNoise}
                  onChange={(e) => setRestoreNoise(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>

            <div className="flex gap-1.5">
              {(
                [
                  ['柔和', 25, 55],
                  ['均衡', 55, 32],
                  ['文字增强', 84, 12],
                ] as const
              ).map(([label, s, n]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setRestoreSharp(s);
                    setRestoreNoise(n);
                  }}
                  className={`flex-1 py-1 rounded-md border text-[11px] ${
                    restoreSharp === s && restoreNoise === n
                      ? 'border-[#635bdf] bg-[#eeedff] text-[#554cca] font-semibold'
                      : surfaceCls
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'new', label: '生成新图放画布' },
                  { id: 'replace', label: '替换原图' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRestoreApplyMode(m.id)}
                  className={`py-1.5 rounded-lg border text-[11px] transition ${
                    restoreApplyMode === m.id ? 'border-[#635bdf] bg-[#eeedff] text-[#554cca] font-semibold' : surfaceCls
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {restoreError && <p className="text-[11px] text-rose-500">{restoreError}</p>}

            <button
              type="button"
              onClick={handleRunRestore}
              className="btn-tactile-primary w-full py-2.5 rounded-xl font-semibold"
            >
              {restoreProgress !== null ? `修复中 ${restoreProgress}% · 点击取消` : '开始修复并应用到画布'}
            </button>
          </>
        )}

        {/* 3. COMPRESS */}
        {panel.kind === 'compress' && (
          <>
            <p className={`text-[11px] ${subTextCls}`}>
              已选中 {panel.nodes.length} 张图片，本地极速转码压缩。
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {(['webp', 'jpeg', 'png', 'avif'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => {
                    setCompressFormat(fmt);
                    setCompressResults([]);
                  }}
                  className={`py-1.5 rounded-lg border uppercase font-semibold transition ${
                    compressFormat === fmt ? 'bg-[#635bdf] border-[#635bdf] text-white' : surfaceCls
                  }`}
                >
                  {fmt === 'jpeg' ? 'JPG' : fmt}
                </button>
              ))}
            </div>

            {compressFormat !== 'png' && (
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>编码质量</span>
                  <span className="font-mono">{compressQuality}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={compressQuality}
                  onChange={(e) => {
                    setCompressQuality(Number(e.target.value));
                    setCompressResults([]);
                  }}
                  className="w-full"
                />
              </div>
            )}

            <div>
              <span className={`block text-[11px] mb-1 ${subTextCls}`}>最大宽度限制</span>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: '原尺寸', val: 0 },
                  { label: '1920px', val: 1920 },
                  { label: '1280px', val: 1280 },
                  { label: '800px', val: 800 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => {
                      setCompressMaxWidth(opt.val);
                      setCompressResults([]);
                    }}
                    className={`py-1 rounded-md border text-[10px] ${
                      compressMaxWidth === opt.val ? 'border-[#635bdf] bg-[#eeedff] text-[#554cca] font-semibold' : surfaceCls
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {compressError && <p className="text-[11px] text-rose-500">{compressError}</p>}

            <button
              type="button"
              disabled={compressBusy}
              onClick={() => void handleRunCompress()}
              className="btn-tactile-primary w-full py-2.5 rounded-xl font-semibold"
            >
              {compressBusy ? '正在压缩编码…' : `开始压缩 (${panel.nodes.length} 张)`}
            </button>

            {compressResults.length > 0 && (
              <div className={`p-2.5 rounded-xl border space-y-2 ${surfaceCls}`}>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {compressResults.map((r) => {
                    const pct = Math.round(((r.origSize - r.outSize) / Math.max(1, r.origSize)) * 100);
                    return (
                      <div key={r.id} className="flex items-center justify-between text-[11px] gap-2">
                        <span className="truncate">{r.name}</span>
                        <span className="font-mono text-emerald-500 shrink-0">
                          {formatBytesCompact(r.origSize)} → {formatBytesCompact(r.outSize)} ({pct >= 0 ? `-${pct}%` : `+${Math.abs(pct)}%`})
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleDownloadCompressed()}
                    className="studio-option flex items-center justify-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {compressResults.length > 1 ? '打包 ZIP' : '下载文件'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      compressResults.forEach((r) =>
                        onApplyToCanvas(panel.nodes.length === 1 ? panel.nodes[0].id : null, {
                          file: r.outFile,
                          mode: 'new',
                          tag: '压缩转换',
                          title: r.name,
                        })
                      );
                    }}
                    className="btn-tactile-dark rounded-lg py-1.5 px-2 text-xs font-medium"
                  >
                    放回画布
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* 4. QUICK EDIT */}
        {panel.kind === 'quick' && (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={`text-[11px] font-medium ${subTextCls}`}>旋转与翻转</span>
                {(quickRotation !== 0 || quickFlipH || quickFlipV || quickCropRatio !== 'original' || quickRadiusPct > 0 || quickWatermark) && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickRotation(0);
                      setQuickFlipH(false);
                      setQuickFlipV(false);
                      setQuickCropRatio('original');
                      setQuickRadiusPct(0);
                      setQuickWatermark('');
                    }}
                    className="text-[10px] text-[#6a64ec] flex items-center gap-0.5 hover:underline"
                  >
                    <RotateCcw className="w-3 h-3" />
                    重置
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setQuickRotation((r) => (r + 90) % 360)}
                  className={`py-1.5 rounded-lg border flex items-center justify-center gap-1 ${surfaceCls}`}
                >
                  <RotateCw className="w-3.5 h-3.5 text-[#5952ce]" />
                  {quickRotation}°
                </button>
                <button
                  type="button"
                  onClick={() => setQuickFlipH((v) => !v)}
                  className={`py-1.5 rounded-lg border flex items-center justify-center gap-1 ${
                    quickFlipH ? 'border-[#635bdf] bg-[#eeedff] text-[#554cca]' : surfaceCls
                  }`}
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                  水平
                </button>
                <button
                  type="button"
                  onClick={() => setQuickFlipV((v) => !v)}
                  className={`py-1.5 rounded-lg border flex items-center justify-center gap-1 ${
                    quickFlipV ? 'border-[#635bdf] bg-[#eeedff] text-[#554cca]' : surfaceCls
                  }`}
                >
                  <FlipVertical className="w-3.5 h-3.5" />
                  垂直
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className={`text-[11px] font-medium flex items-center gap-1 ${subTextCls}`}>
                <Crop className="w-3.5 h-3.5 text-[#5952ce]" />
                比例裁剪 & 圆角 ({quickRadiusPct}%)
              </span>
              <div className="grid grid-cols-5 gap-1">
                {QUICK_CROP_RATIOS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setQuickCropRatio(r.id)}
                    className={`py-1 rounded-md border text-[10px] ${
                      quickCropRatio === r.id ? 'bg-[#635bdf] border-[#635bdf] text-white font-semibold' : surfaceCls
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={0}
                max={50}
                value={quickRadiusPct}
                onChange={(e) => setQuickRadiusPct(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <span className={`text-[11px] font-medium ${subTextCls}`}>平铺水印</span>
              <input
                type="text"
                value={quickWatermark}
                onChange={(e) => setQuickWatermark(e.target.value)}
                placeholder="输入水印文字（留空不加）…"
                className={`w-full px-2.5 py-1.5 rounded-lg border outline-none focus:border-[#5f56da] ${surfaceCls}`}
              />
              {quickWatermark.trim() && (
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={quickWatermarkOpacity}
                  onChange={(e) => setQuickWatermarkOpacity(Number(e.target.value))}
                  className="w-full"
                />
              )}
            </div>

            {quickPalette.length > 0 && (
              <div className="space-y-1.5">
                <span className={`text-[11px] font-medium ${subTextCls}`}>主色调提取（点击复制）</span>
                <div className="flex gap-1.5">
                  {quickPalette.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      title={hex}
                      onClick={() => {
                        void navigator.clipboard?.writeText(hex);
                        setCopiedHex(hex);
                        setTimeout(() => setCopiedHex(null), 1400);
                      }}
                      className="flex-1 h-7 rounded-lg border border-black/10 flex items-center justify-center"
                      style={{ backgroundColor: hex }}
                    >
                      {copiedHex === hex && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                disabled={quickBusy}
                onClick={() => void handleApplyQuick('replace')}
                className="btn-tactile-primary py-2 rounded-xl font-semibold"
              >
                {quickBusy ? '处理中…' : '应用替换原图'}
              </button>
              <button
                type="button"
                disabled={quickBusy}
                onClick={() => void handleApplyQuick('new')}
                className="studio-option py-2 rounded-xl font-medium"
              >
                另存为新图
              </button>
              <button
                type="button"
                disabled={quickBusy}
                onClick={() => void handleExportIcons()}
                className="studio-option col-span-2 py-2 rounded-xl flex items-center justify-center gap-1.5"
              >
                <Archive className="w-3.5 h-3.5 text-[#5952ce]" />
                导出 ICO + 多尺寸图标包 ZIP
              </button>
            </div>
          </>
        )}

        {/* 5. COLLAGE */}
        {panel.kind === 'collage' && (
          <>
            <p className={`text-[11px] ${subTextCls}`}>
              已选中 {panel.nodes.length} 张画布图片，一键生成拼图。
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'horizontal', label: '横向拼接' },
                  { id: 'vertical', label: '纵向长图' },
                  { id: 'grid2', label: '2列网格' },
                  { id: 'grid3', label: '3列网格' },
                ] as const
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setCollageLayout(l.id)}
                  className={`py-1.5 rounded-lg border font-medium ${
                    collageLayout === l.id ? 'bg-[#635bdf] border-[#635bdf] text-white' : surfaceCls
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span>图片间距</span>
                <span className="font-mono">{collageGap} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                value={collageGap}
                onChange={(e) => setCollageGap(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: '纯白', hex: '#ffffff' },
                { label: '暖纸', hex: '#f3f0ec' },
                { label: '深黑', hex: '#141210' },
                { label: '透明', hex: 'transparent' },
              ].map((bg) => (
                <button
                  key={bg.hex}
                  type="button"
                  onClick={() => setCollageBg(bg.hex)}
                  className={`py-1 rounded-md border text-[11px] ${
                    collageBg === bg.hex ? 'border-[#635bdf] bg-[#eeedff] text-[#554cca] font-semibold' : surfaceCls
                  }`}
                >
                  {bg.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={collageBusy}
              onClick={() => void handleApplyCollage()}
              className="btn-tactile-primary w-full py-2.5 rounded-xl font-semibold"
            >
              {collageBusy ? '正在合成拼图…' : '生成拼图放入画布'}
            </button>
          </>
        )}

        {/* 6. AI GENERATE */}
        {panel.kind === 'ai' && (
          <AiGenerateModal
            initialMode={panel.mode}
            referenceImage={
              panel.node
                ? { file: panel.node.file, url: panel.node.url, title: panel.node.title }
                : null
            }
            providerConfig={aiConfig}
            onOpenSettings={() =>
              onSwitchPanel({
                kind: 'ai-settings',
                returnToAi: { mode: panel.mode, node: panel.node },
              })
            }
            onGenerated={(res, meta) => onAiGenerated(res, meta, panel.node?.id ?? null)}
          />
        )}

        {/* 7. AI SETTINGS */}
        {panel.kind === 'ai-settings' && (
          <AiSettingsModal
            config={aiConfig}
            onSave={onSaveAiConfig}
            onClose={() =>
              onSwitchPanel(
                panel.returnToAi
                  ? { kind: 'ai', mode: panel.returnToAi.mode, node: panel.returnToAi.node }
                  : null
              )
            }
          />
        )}
      </div>
    </div>
  );
};
