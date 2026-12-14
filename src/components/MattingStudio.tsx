import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  ChevronDown,
  ChevronUp,
  Download,
  Eraser,
  MousePointerClick,
  Redo2,
  RotateCcw,
  Sparkles,
  SplitSquareHorizontal,
  SquareDashedMousePointer,
  Undo2,
  Upload,
} from 'lucide-react';
import { aiMattingClient } from '../services/aiMattingClient';
import type {
  BrushTool,
  ModelProgress,
  RefinementSettings,
  SamBooleanMode,
  SamBox,
  SamPoint,
  StudioMode,
} from '../types/studio';
import { applyMaskBoolean, buildRefinedRGBA } from '../utils/maskAlgorithms';

const BG_PRESETS = [
  { id: 'checker', label: '透明', color: 'transparent' },
  { id: 'white', label: '纯白', color: '#ffffff' },
  { id: 'black', label: '纯黑', color: '#000000' },
  { id: 'id-blue', label: '证件蓝', color: '#438edb' },
  { id: 'id-red', label: '证件红', color: '#d9363e' },
];

export const MattingStudio: React.FC = () => {
  const [imageKey, setImageKey] = useState<string>('');
  const [imgSize, setImgSize] = useState<{ width: number; height: number } | null>(null);
  const srcRGBARef = useRef<Uint8ClampedArray | null>(null);

  const [rawMask, setRawMask] = useState<Uint8ClampedArray | null>(null);
  const [hasMatted, setHasMatted] = useState<boolean>(false);
  const [matteDurationMs, setMatteDurationMs] = useState<number | null>(null);
  const [historyState, setHistoryState] = useState<{
    entries: Array<{ mask: Uint8ClampedArray; hasMatted: boolean }>;
    index: number;
  }>({ entries: [], index: -1 });
  const [progress, setProgress] = useState<ModelProgress>({ status: 'idle', message: '' });

  // Simplified 3-mode workflow
  const [mode, setMode] = useState<StudioMode>('auto');
  const [samTool, setSamTool] = useState<'point' | 'box'>('point');
  const [samBooleanMode, setSamBooleanMode] = useState<SamBooleanMode>('replace');
  const [samPoints, setSamPoints] = useState<SamPoint[]>([]);
  const [samBox, setSamBox] = useState<SamBox | null>(null);

  const [brushTool, setBrushTool] = useState<BrushTool>('keep');
  const [brushSize, setBrushSize] = useState<number>(28);

  const [showMoreRefine, setShowMoreRefine] = useState<boolean>(false);
  const [refinement, setRefinement] = useState<RefinementSettings>({
    guidedFilterRadius: 2,
    morphRadius: 0,
    featherRadius: 0,
    decontaminate: 35,
    stickerOutlineWidth: 0,
    stickerOutlineColor: '#ffffff',
  });

  const [bgPreset, setBgPreset] = useState<string>('checker');
  const [customBg, setCustomBg] = useState<string>('#10b981');
  const [splitCompare, setSplitCompare] = useState<boolean>(false);
  const [splitPos, setSplitPos] = useState<number>(50);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastDrawPosRef = useRef<{ x: number; y: number } | null>(null);
  const workingMaskRef = useRef<Uint8ClampedArray | null>(null);
  const boxStartRef = useRef<{ x: number; y: number } | null>(null);

  const canUndo = historyState.index > 0;
  const canRedo = historyState.index >= 0 && historyState.index < historyState.entries.length - 1;

  const pushMaskHistory = useCallback((mask: Uint8ClampedArray, matted: boolean) => {
    const nextMask = new Uint8ClampedArray(mask);
    setHistoryState((prev) => {
      const sliced = prev.entries.slice(0, prev.index + 1);
      const appended = [...sliced, { mask: nextMask, hasMatted: matted }].slice(-30);
      return { entries: appended, index: appended.length - 1 };
    });
    setRawMask(nextMask);
    setHasMatted(matted);
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryState((prev) => {
      if (prev.index <= 0) return prev;
      const nextIdx = prev.index - 1;
      const entry = prev.entries[nextIdx];
      setRawMask(new Uint8ClampedArray(entry.mask));
      setHasMatted(entry.hasMatted);
      return { ...prev, index: nextIdx };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryState((prev) => {
      if (prev.index < 0 || prev.index >= prev.entries.length - 1) return prev;
      const nextIdx = prev.index + 1;
      const entry = prev.entries[nextIdx];
      setRawMask(new Uint8ClampedArray(entry.mask));
      setHasMatted(entry.hasMatted);
      return { ...prev, index: nextIdx };
    });
  }, []);

  // Keyboard shortcut: Ctrl+Z / Cmd+Z to undo, Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y to redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const runAutoMatte = useCallback(
    async (rgba: Uint8ClampedArray, w: number, h: number) => {
      const startTime = performance.now();
      try {
        const mask = await aiMattingClient.runAutoMatte(rgba, w, h, setProgress);
        const elapsed = Math.round(performance.now() - startTime);
        setSamPoints([]);
        setSamBox(null);
        pushMaskHistory(mask, true);
        setMatteDurationMs(elapsed);
      } catch (err) {
        setProgress({
          status: 'error',
          message: err instanceof Error ? err.message : '抠图失败',
        });
      }
    },
    [pushMaskHistory]
  );

  const loadImageFile = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const maxSide = 1600;
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      const rgba = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);

      srcRGBARef.current = rgba;
      const fullOpaque = new Uint8ClampedArray(w * h).fill(255);
      setImgSize({ width: w, height: h });
      setImageKey(`${file.name}-${file.size}-${Date.now()}`);
      setHistoryState({
        entries: [{ mask: new Uint8ClampedArray(fullOpaque), hasMatted: false }],
        index: 0,
      });
      setRawMask(fullOpaque);
      setHasMatted(false);
      setMatteDurationMs(null);
      setProgress({ status: 'idle', message: '' });
      setSamPoints([]);
      setSamBox(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, []);

  // Support Ctrl+V / Cmd+V image paste
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            loadImageFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadImageFile]);

  const refined = useMemo(() => {
    if (!srcRGBARef.current || !rawMask || !imgSize) return null;
    return buildRefinedRGBA(srcRGBARef.current, rawMask, imgSize.width, imgSize.height, {
      morphRadius: refinement.morphRadius,
      guidedFilterRadius: refinement.guidedFilterRadius,
      featherRadius: refinement.featherRadius,
      decontaminate: refinement.decontaminate,
    });
  }, [
    rawMask,
    imgSize,
    refinement.morphRadius,
    refinement.guidedFilterRadius,
    refinement.featherRadius,
    refinement.decontaminate,
  ]);

  // Render preview canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgSize || !srcRGBARef.current) return;
    const { width, height } = imgSize;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);

    if (bgPreset !== 'checker') {
      const bgColor =
        bgPreset === 'custom'
          ? customBg
          : BG_PRESETS.find((b) => b.id === bgPreset)?.color ?? 'transparent';
      if (bgColor !== 'transparent') {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
      }
    }

    if (refined) {
      const cutoutCanvas = document.createElement('canvas');
      cutoutCanvas.width = width;
      cutoutCanvas.height = height;
      cutoutCanvas
        .getContext('2d')!
        .putImageData(new ImageData(new Uint8ClampedArray(refined.rgba), width, height), 0, 0);

      if (refinement.stickerOutlineWidth > 0) {
        ctx.save();
        ctx.shadowColor = refinement.stickerOutlineColor;
        const r = refinement.stickerOutlineWidth;
        for (let i = 0; i < 12; i++) {
          const angle = (i / 12) * Math.PI * 2;
          ctx.drawImage(cutoutCanvas, Math.cos(angle) * r, Math.sin(angle) * r);
        }
        ctx.restore();
      }
      ctx.drawImage(cutoutCanvas, 0, 0);
    }

    if (splitCompare && srcRGBARef.current) {
      const splitX = Math.round((splitPos / 100) * width);
      const origCanvas = document.createElement('canvas');
      origCanvas.width = width;
      origCanvas.height = height;
      origCanvas
        .getContext('2d')!
        .putImageData(
          new ImageData(new Uint8ClampedArray(srcRGBARef.current), width, height),
          0,
          0
        );
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, height);
      ctx.clip();
      ctx.drawImage(origCanvas, 0, 0);
      ctx.restore();

      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = Math.max(2, width / 400);
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, height);
      ctx.stroke();
    }

    if (mode === 'sam') {
      for (const pt of samPoints) {
        const px = pt.x * width;
        const py = pt.y * height;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(6, width / 110), 0, Math.PI * 2);
        ctx.fillStyle = pt.label === 1 ? '#22c55e' : '#ef4444';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }

      if (samBox) {
        const x = Math.min(samBox.x1, samBox.x2) * width;
        const y = Math.min(samBox.y1, samBox.y2) * height;
        const w = Math.abs(samBox.x2 - samBox.x1) * width;
        const h = Math.abs(samBox.y2 - samBox.y1) * height;
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = Math.max(2, width / 350);
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
      }
    }
  }, [
    imgSize,
    refined,
    bgPreset,
    customBg,
    splitCompare,
    splitPos,
    mode,
    samPoints,
    samBox,
    refinement.stickerOutlineWidth,
    refinement.stickerOutlineColor,
  ]);

  const triggerSamPrompt = async (points: SamPoint[], box: SamBox | null) => {
    if (!srcRGBARef.current || !imgSize || !rawMask) return;
    if (points.length === 0 && !box) return;
    try {
      const samMask = await aiMattingClient.runSamPrompt(
        imageKey,
        srcRGBARef.current,
        imgSize.width,
        imgSize.height,
        points,
        box,
        setProgress
      );
      const combined = applyMaskBoolean(rawMask, samMask, samBooleanMode);
      pushMaskHistory(combined, true);
    } catch (err) {
      setProgress({
        status: 'error',
        message: err instanceof Error ? err.message : '主体识别失败',
      });
    }
  };

  const getCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { nx, ny, px: nx * canvas.width, py: ny * canvas.height };
  };

  const paintBrushLine = (
    mask: Uint8ClampedArray,
    width: number,
    height: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    value: number
  ) => {
    const r = Math.max(1, brushSize);
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(dist / (r * 0.3)));
    for (let s = 0; s <= steps; s++) {
      const cx = x0 + ((x1 - x0) * s) / steps;
      const cy = y0 + ((y1 - y0) * s) / steps;
      const minX = Math.max(0, Math.floor(cx - r));
      const maxX = Math.min(width - 1, Math.ceil(cx + r));
      const minY = Math.max(0, Math.floor(cy - r));
      const maxY = Math.min(height - 1, Math.ceil(cy + r));
      const r2 = r * r;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) {
            mask[y * width + x] = value;
          }
        }
      }
    }
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!imgSize || !rawMask) return;
    const { nx, ny, px, py } = getCanvasCoords(e);

    if (mode === 'sam') {
      if (samTool === 'point') {
        const pt: SamPoint = { x: nx, y: ny, label: e.button === 2 ? 0 : 1 };
        const nextPts = samBooleanMode === 'replace' ? [...samPoints, pt] : [pt];
        setSamPoints(nextPts);
        void triggerSamPrompt(nextPts, null);
      } else {
        boxStartRef.current = { x: nx, y: ny };
        setSamBox({ x1: nx, y1: ny, x2: nx, y2: ny });
      }
      return;
    }

    if (mode === 'brush') {
      isDrawingRef.current = true;
      lastDrawPosRef.current = { x: px, y: py };
      const copy = new Uint8ClampedArray(rawMask);
      paintBrushLine(
        copy,
        imgSize.width,
        imgSize.height,
        px,
        py,
        px,
        py,
        brushTool === 'keep' ? 255 : 0
      );
      workingMaskRef.current = copy;
      setRawMask(copy);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!imgSize) return;
    const { nx, ny, px, py } = getCanvasCoords(e);

    if (mode === 'sam' && samTool === 'box' && boxStartRef.current) {
      setSamBox({ x1: boxStartRef.current.x, y1: boxStartRef.current.y, x2: nx, y2: ny });
      return;
    }

    if (mode === 'brush' && isDrawingRef.current && workingMaskRef.current && lastDrawPosRef.current) {
      const copy = new Uint8ClampedArray(workingMaskRef.current);
      paintBrushLine(
        copy,
        imgSize.width,
        imgSize.height,
        lastDrawPosRef.current.x,
        lastDrawPosRef.current.y,
        px,
        py,
        brushTool === 'keep' ? 255 : 0
      );
      lastDrawPosRef.current = { x: px, y: py };
      workingMaskRef.current = copy;
      setRawMask(copy);
    }
  };

  const handleCanvasMouseUp = () => {
    if (mode === 'sam' && samTool === 'box' && boxStartRef.current && samBox) {
      boxStartRef.current = null;
      if (Math.abs(samBox.x2 - samBox.x1) > 0.01 && Math.abs(samBox.y2 - samBox.y1) > 0.01) {
        void triggerSamPrompt([], samBox);
      }
      return;
    }

    if (isDrawingRef.current && workingMaskRef.current) {
      isDrawingRef.current = false;
      lastDrawPosRef.current = null;
      pushMaskHistory(workingMaskRef.current, true);
      workingMaskRef.current = null;
    }
  };

  const handleExportPng = () => {
    if (!imgSize || !refined) return;
    const canvas = document.createElement('canvas');
    canvas.width = imgSize.width;
    canvas.height = imgSize.height;
    const ctx = canvas.getContext('2d')!;

    if (bgPreset !== 'checker') {
      const bgColor =
        bgPreset === 'custom'
          ? customBg
          : BG_PRESETS.find((b) => b.id === bgPreset)?.color ?? 'transparent';
      if (bgColor !== 'transparent') {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }

    const cutoutCanvas = document.createElement('canvas');
    cutoutCanvas.width = imgSize.width;
    cutoutCanvas.height = imgSize.height;
    cutoutCanvas
      .getContext('2d')!
      .putImageData(new ImageData(new Uint8ClampedArray(refined.rgba), imgSize.width, imgSize.height), 0, 0);

    if (refinement.stickerOutlineWidth > 0) {
      ctx.save();
      ctx.shadowColor = refinement.stickerOutlineColor;
      const r = refinement.stickerOutlineWidth;
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2;
        ctx.drawImage(cutoutCanvas, Math.cos(angle) * r, Math.sin(angle) * r);
      }
      ctx.restore();
    }
    ctx.drawImage(cutoutCanvas, 0, 0);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cutout-${Date.now()}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      {/* Main Large Canvas Area */}
      <div className="lg:col-span-8 xl:col-span-9 flex flex-col bg-neutral-900/60 border border-neutral-800 rounded-2xl overflow-hidden">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-neutral-800 bg-neutral-950/60">
          <div className="flex items-center gap-2.5 text-xs">
            <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white font-medium flex items-center gap-1.5 transition">
              <Upload className="w-3.5 h-3.5" />
              <span>换图</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) loadImageFile(file);
                }}
              />
            </label>
            {imgSize && (
              <>
                {progress.status === 'loading' || progress.status === 'running' ? (
                  <span className="px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 font-medium animate-pulse">
                    {progress.message} {typeof progress.progress === 'number' ? `${progress.progress}%` : ''}
                  </span>
                ) : progress.status === 'error' ? (
                  <span className="px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 font-medium truncate max-w-[240px]">
                    {progress.message}
                  </span>
                ) : hasMatted ? (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-medium">
                    ✓ 已抠图{matteDurationMs !== null ? ` (${(matteDurationMs / 1000).toFixed(1)}s)` : ''}
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 font-medium">
                    未抠图（原图）
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              title="撤销上一步 (Ctrl+Z)"
              className="px-2 py-1.5 rounded-lg border border-neutral-800 text-xs text-neutral-300 hover:bg-neutral-800 disabled:opacity-30 flex items-center gap-1"
            >
              <Undo2 className="w-3.5 h-3.5" />
              撤销
            </button>
            <button
              onClick={handleRedo}
              disabled={!canRedo}
              title="重做 (Ctrl+Shift+Z)"
              className="p-1.5 rounded-lg border border-neutral-800 text-neutral-300 hover:bg-neutral-800 disabled:opacity-30"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setSplitCompare(!splitCompare)}
              disabled={!imgSize}
              className={`px-2.5 py-1.5 rounded-lg text-xs border flex items-center gap-1.5 ${
                splitCompare
                  ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                  : 'border-neutral-800 text-neutral-300 hover:border-neutral-700'
              }`}
            >
              <SplitSquareHorizontal className="w-3.5 h-3.5" />
              原图对比
            </button>
            <button
              onClick={handleExportPng}
              disabled={!imgSize}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              导出 PNG
            </button>
          </div>
        </div>

        {(progress.status === 'loading' || progress.status === 'running') && (
          <div className="h-1 w-full bg-neutral-800">
            <div
              className="h-full bg-indigo-500 transition-all duration-200"
              style={{ width: `${progress.progress ?? 100}%` }}
            />
          </div>
        )}

        {/* Canvas */}
        <div
          className="flex-1 relative flex items-center justify-center p-4 bg-checkerboard overflow-hidden min-h-[500px]"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file && file.type.startsWith('image/')) loadImageFile(file);
          }}
        >
          {!imgSize ? (
            <label className="cursor-pointer flex flex-col items-center justify-center p-12 border-2 border-dashed border-neutral-700 hover:border-indigo-500 rounded-2xl bg-neutral-950/75 transition text-center">
              <Upload className="w-10 h-10 text-indigo-400 mb-3" />
              <p className="text-sm font-medium text-neutral-100">拖入图片、点击上传或 Ctrl+V 粘贴</p>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) loadImageFile(file);
                }}
              />
            </label>
          ) : (
            <div className="relative max-w-full max-h-full flex flex-col items-center">
              <canvas
                ref={canvasRef}
                onContextMenu={(e) => e.preventDefault()}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseUp}
                className={`max-w-full max-h-[72vh] object-contain shadow-2xl rounded-lg ${
                  mode !== 'auto' ? 'cursor-crosshair' : 'cursor-default'
                }`}
              />
              {splitCompare && (
                <div className="mt-3 w-64 flex items-center gap-2 bg-neutral-950/90 px-3 py-1.5 rounded-full border border-neutral-800">
                  <span className="text-[10px] text-neutral-400">原图</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={splitPos}
                    onChange={(e) => setSplitPos(Number(e.target.value))}
                    className="flex-1 accent-indigo-500"
                  />
                  <span className="text-[10px] text-neutral-400">抠图</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Compact Right Control Panel */}
      <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4 bg-neutral-900/80 border border-neutral-800 rounded-2xl p-4 overflow-y-auto">
        {/* 3 Clear Mode Tabs */}
        <div className="grid grid-cols-3 gap-1 bg-neutral-950 p-1 rounded-xl border border-neutral-800">
          <button
            onClick={() => setMode('auto')}
            className={`py-2 rounded-lg text-xs font-medium flex flex-col items-center gap-1 transition ${
              mode === 'auto' ? 'bg-indigo-600 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            智能抠图
          </button>
          <button
            onClick={() => setMode('sam')}
            className={`py-2 rounded-lg text-xs font-medium flex flex-col items-center gap-1 transition ${
              mode === 'sam' ? 'bg-sky-600 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            选主体/扣物
          </button>
          <button
            onClick={() => setMode('brush')}
            className={`py-2 rounded-lg text-xs font-medium flex flex-col items-center gap-1 transition ${
              mode === 'brush' ? 'bg-amber-600 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Brush className="w-3.5 h-3.5" />
            画笔微调
          </button>
        </div>

        {/* Mode-specific Controls */}
        {mode === 'auto' && (
          <div className="space-y-2">
            <button
              disabled={!imgSize || progress.status === 'loading' || progress.status === 'running'}
              onClick={() => {
                if (srcRGBARef.current && imgSize) {
                  void runAutoMatte(srcRGBARef.current, imgSize.width, imgSize.height);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {progress.status === 'loading' || progress.status === 'running'
                ? '抠图中...'
                : hasMatted
                  ? '重新抠图'
                  : '一键抠图'}
            </button>
            <button
              disabled={!imgSize || !hasMatted}
              onClick={() => {
                if (imgSize) {
                  pushMaskHistory(new Uint8ClampedArray(imgSize.width * imgSize.height).fill(255), false);
                  setMatteDurationMs(null);
                  setProgress({ status: 'idle', message: '' });
                }
              }}
              className="w-full py-1.5 rounded-xl border border-neutral-800 text-xs text-neutral-400 hover:text-neutral-200 disabled:opacity-30 flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3 h-3" />
              还原原图
            </button>
          </div>
        )}

        {mode === 'sam' && (
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              {(
                [
                  { id: 'replace', label: '只留点击物体' },
                  { id: 'union', label: '加回点击物体 (+)' },
                  { id: 'subtract', label: '扣掉点击物体 (-)' },
                ] as const
              ).map((op) => (
                <button
                  key={op.id}
                  onClick={() => setSamBooleanMode(op.id)}
                  className={`w-full py-2 px-3 rounded-lg text-xs text-left border transition ${
                    samBooleanMode === op.id
                      ? 'bg-sky-500/20 border-sky-500 text-sky-100 font-medium'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {op.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setSamTool('point')}
                className={`py-1.5 rounded-lg text-xs border flex items-center justify-center gap-1 ${
                  samTool === 'point'
                    ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                    : 'border-neutral-800 text-neutral-400'
                }`}
              >
                <MousePointerClick className="w-3.5 h-3.5" /> 点选
              </button>
              <button
                onClick={() => setSamTool('box')}
                className={`py-1.5 rounded-lg text-xs border flex items-center justify-center gap-1 ${
                  samTool === 'box'
                    ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                    : 'border-neutral-800 text-neutral-400'
                }`}
              >
                <SquareDashedMousePointer className="w-3.5 h-3.5" /> 框选
              </button>
            </div>

            {(samPoints.length > 0 || samBox) && (
              <button
                onClick={() => {
                  setSamPoints([]);
                  setSamBox(null);
                }}
                className="w-full py-1.5 rounded-lg border border-neutral-800 text-xs text-neutral-400 hover:text-white"
              >
                清除标记
              </button>
            )}
          </div>
        )}

        {mode === 'brush' && (
          <div className="space-y-3 bg-neutral-950/60 border border-neutral-800/80 rounded-xl p-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setBrushTool('keep')}
                className={`py-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                  brushTool === 'keep'
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-400'
                }`}
              >
                <Brush className="w-3.5 h-3.5" /> 涂抹保留
              </button>
              <button
                onClick={() => setBrushTool('erase')}
                className={`py-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                  brushTool === 'erase'
                    ? 'bg-rose-500/20 border-rose-500 text-rose-200'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-400'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" /> 涂抹擦除
              </button>
            </div>
            <div>
              <div className="flex justify-between text-xs text-neutral-400 mb-1">
                <span>画笔粗细</span>
                <span>{brushSize}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={100}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
            <div className="flex gap-2 pt-1">
              <button
                onClick={handleUndo}
                disabled={!canUndo}
                className="flex-1 py-1.5 rounded-lg border border-neutral-800 bg-neutral-900 text-xs text-neutral-200 hover:bg-neutral-800 flex items-center justify-center gap-1 disabled:opacity-30"
              >
                <Undo2 className="w-3.5 h-3.5" /> 撤销上一步
              </button>
              <button
                onClick={handleRedo}
                disabled={!canRedo}
                className="flex-1 py-1.5 rounded-lg border border-neutral-800 bg-neutral-900 text-xs text-neutral-200 hover:bg-neutral-800 flex items-center justify-center gap-1 disabled:opacity-30"
              >
                <Redo2 className="w-3.5 h-3.5" /> 重做
              </button>
            </div>
          </div>
        )}

        {/* Simple Edge Refinement */}
        <div className="border-t border-neutral-800 pt-3 space-y-3">
          <div>
            <div className="flex justify-between text-xs text-neutral-300 mb-1">
              <span>边缘贴合</span>
              <span className="text-indigo-400">{refinement.guidedFilterRadius}</span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              value={refinement.guidedFilterRadius}
              onChange={(e) =>
                setRefinement((r) => ({ ...r, guidedFilterRadius: Number(e.target.value) }))
              }
              className="w-full accent-indigo-500"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-neutral-300 mb-1">
              <span>消除白边 / 溢色</span>
              <span className="text-emerald-400">{refinement.decontaminate}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={refinement.decontaminate}
              onChange={(e) =>
                setRefinement((r) => ({ ...r, decontaminate: Number(e.target.value) }))
              }
              className="w-full accent-emerald-500"
            />
          </div>

          <button
            onClick={() => setShowMoreRefine(!showMoreRefine)}
            className="w-full py-1.5 text-xs text-neutral-400 hover:text-neutral-200 flex items-center justify-between"
          >
            <span>更多边缘与贴纸描边设置</span>
            {showMoreRefine ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showMoreRefine && (
            <div className="space-y-3 pt-1 border-t border-neutral-800/60">
              <div>
                <div className="flex justify-between text-xs text-neutral-300 mb-1">
                  <span>边缘收缩 / 扩张</span>
                  <span>{refinement.morphRadius}px</span>
                </div>
                <input
                  type="range"
                  min={-8}
                  max={8}
                  value={refinement.morphRadius}
                  onChange={(e) =>
                    setRefinement((r) => ({ ...r, morphRadius: Number(e.target.value) }))
                  }
                  className="w-full accent-indigo-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-neutral-300 mb-1">
                  <span>边缘羽化</span>
                  <span>{refinement.featherRadius}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={refinement.featherRadius}
                  onChange={(e) =>
                    setRefinement((r) => ({ ...r, featherRadius: Number(e.target.value) }))
                  }
                  className="w-full accent-indigo-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-neutral-300 mb-1">
                  <span>贴纸描边</span>
                  <span>{refinement.stickerOutlineWidth}px</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={refinement.stickerOutlineWidth}
                    onChange={(e) =>
                      setRefinement((r) => ({ ...r, stickerOutlineWidth: Number(e.target.value) }))
                    }
                    className="flex-1 accent-purple-500"
                  />
                  <input
                    type="color"
                    value={refinement.stickerOutlineColor}
                    onChange={(e) =>
                      setRefinement((r) => ({ ...r, stickerOutlineColor: e.target.value }))
                    }
                    className="w-6 h-6 rounded bg-transparent border border-neutral-700 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Background Presets */}
        <div className="border-t border-neutral-800 pt-3">
          <div className="text-xs text-neutral-400 mb-2">预览 / 导出背景</div>
          <div className="grid grid-cols-3 gap-1.5">
            {BG_PRESETS.map((b) => (
              <button
                key={b.id}
                onClick={() => setBgPreset(b.id)}
                className={`py-1.5 px-2 rounded-lg text-xs border flex items-center justify-center gap-1.5 ${
                  bgPreset === b.id
                    ? 'border-indigo-500 bg-indigo-500/15 text-white'
                    : 'border-neutral-800 bg-neutral-950 text-neutral-300'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full border border-neutral-600"
                  style={{
                    background:
                      b.id === 'checker'
                        ? 'repeating-conic-gradient(#52525b 0% 25%, #27272a 0% 50%) 50% / 8px 8px'
                        : b.color,
                  }}
                />
                {b.label}
              </button>
            ))}
            <label
              onClick={() => setBgPreset('custom')}
              className={`cursor-pointer py-1.5 px-2 rounded-lg text-xs border flex items-center justify-center gap-1 ${
                bgPreset === 'custom'
                  ? 'border-indigo-500 bg-indigo-500/15 text-white'
                  : 'border-neutral-800 bg-neutral-950 text-neutral-300'
              }`}
            >
              <input
                type="color"
                value={customBg}
                onChange={(e) => {
                  setCustomBg(e.target.value);
                  setBgPreset('custom');
                }}
                className="w-3.5 h-3.5 bg-transparent border-0 p-0 cursor-pointer"
              />
              自选
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
