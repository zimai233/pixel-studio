import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Download,
  Eraser,
  Layers,
  MousePointerClick,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  SquareDashedMousePointer,
  Undo2,
  Upload,
} from 'lucide-react';
import { aiMattingClient } from '../services/aiMattingClient';
import type {
  BrushMode,
  MattingModelId,
  ModelProgress,
  RefinementSettings,
  SamBooleanMode,
  SamBox,
  SamPoint,
} from '../types/studio';
import { applyMaskBoolean, buildRefinedRGBA } from '../utils/maskAlgorithms';

const MODEL_OPTIONS: Array<{ id: MattingModelId; name: string; tag: string; desc: string }> = [
  { id: 'rmbg-1.4', name: 'RMBG-1.4', tag: '通用 / 真人', desc: '摄影、人物、电商商品综合最稳' },
  { id: 'birefnet-lite', name: 'BiRefNet-lite', tag: '发丝 / 镂空', desc: '双向参考架构，发丝与细节更锐利' },
  { id: 'anime-seg', name: 'SkyTNT Anime', tag: '动漫 / 二次元', desc: '专治二次元线稿、平涂、飘逸长发' },
  { id: 'modnet', name: 'MODNet', tag: '人像极速', desc: '轻量人像模型，低配设备也流畅' },
];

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

  // Raw mask before real-time refinement sliders
  const [rawMask, setRawMask] = useState<Uint8ClampedArray | null>(null);
  const [history, setHistory] = useState<Uint8ClampedArray[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);

  const [selectedModel, setSelectedModel] = useState<MattingModelId>('rmbg-1.4');
  const [progress, setProgress] = useState<ModelProgress>({ status: 'idle', message: '就绪' });

  // Interactive SAM state
  const [brushMode, setBrushMode] = useState<BrushMode>('none');
  const [samLabel, setSamLabel] = useState<1 | 0>(1);
  const [samBooleanMode, setSamBooleanMode] = useState<SamBooleanMode>('replace');
  const [samPoints, setSamPoints] = useState<SamPoint[]>([]);
  const [samBox, setSamBox] = useState<SamBox | null>(null);
  const [brushSize, setBrushSize] = useState<number>(28);

  // Refinement sliders
  const [refinement, setRefinement] = useState<RefinementSettings>({
    guidedFilterRadius: 2,
    morphRadius: 0,
    featherRadius: 0,
    decontaminate: 35,
    stickerOutlineWidth: 0,
    stickerOutlineColor: '#ffffff',
  });

  // Preview options
  const [bgPreset, setBgPreset] = useState<string>('checker');
  const [customBg, setCustomBg] = useState<string>('#10b981');
  const [splitCompare, setSplitCompare] = useState<boolean>(false);
  const [splitPos, setSplitPos] = useState<number>(50);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastDrawPosRef = useRef<{ x: number; y: number } | null>(null);
  const workingMaskRef = useRef<Uint8ClampedArray | null>(null);
  const boxStartRef = useRef<{ x: number; y: number } | null>(null);

  const pushMaskHistory = useCallback(
    (mask: Uint8ClampedArray) => {
      const next = new Uint8ClampedArray(mask);
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const appended = [...sliced, next].slice(-20);
        setHistoryIdx(appended.length - 1);
        return appended;
      });
      setRawMask(next);
    },
    [historyIdx]
  );

  const handleUndo = () => {
    if (historyIdx > 0) {
      const nextIdx = historyIdx - 1;
      setHistoryIdx(nextIdx);
      setRawMask(new Uint8ClampedArray(history[nextIdx]));
    }
  };

  const handleRedo = () => {
    if (historyIdx < history.length - 1) {
      const nextIdx = historyIdx + 1;
      setHistoryIdx(nextIdx);
      setRawMask(new Uint8ClampedArray(history[nextIdx]));
    }
  };

  const loadImageFile = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      // Cap working resolution to 1800px max side for snappy browser interaction
      const maxSide = 1800;
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;

      srcRGBARef.current = new Uint8ClampedArray(data);
      const fullOpaque = new Uint8ClampedArray(w * h).fill(255);
      setImgSize({ width: w, height: h });
      setImageKey(`${file.name}-${file.size}-${Date.now()}`);
      setHistory([fullOpaque]);
      setHistoryIdx(0);
      setRawMask(fullOpaque);
      setSamPoints([]);
      setSamBox(null);
      setProgress({ status: 'idle', message: `已加载 ${w}×${h}，请选择模型一键抠图或点击主体` });
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, []);

  // Compute refined RGBA whenever rawMask or refinement sliders change
  const refined = useMemo(() => {
    if (!srcRGBARef.current || !rawMask || !imgSize) return null;
    return buildRefinedRGBA(srcRGBARef.current, rawMask, imgSize.width, imgSize.height, {
      morphRadius: refinement.morphRadius,
      guidedFilterRadius: refinement.guidedFilterRadius,
      featherRadius: refinement.featherRadius,
      decontaminate: refinement.decontaminate,
    });
  }, [rawMask, imgSize, refinement.morphRadius, refinement.guidedFilterRadius, refinement.featherRadius, refinement.decontaminate]);

  // Render preview canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgSize || !srcRGBARef.current) return;
    const { width, height } = imgSize;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);

    // Draw background if not transparent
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

    // Draw cutout result
    if (refined) {
      const cutoutCanvas = document.createElement('canvas');
      cutoutCanvas.width = width;
      cutoutCanvas.height = height;
      const cCtx = cutoutCanvas.getContext('2d')!;
      cCtx.putImageData(new ImageData(new Uint8ClampedArray(refined.rgba), width, height), 0, 0);

      if (refinement.stickerOutlineWidth > 0) {
        ctx.save();
        ctx.shadowColor = refinement.stickerOutlineColor;
        const r = refinement.stickerOutlineWidth;
        const steps = 12;
        for (let i = 0; i < steps; i++) {
          const angle = (i / steps) * Math.PI * 2;
          ctx.drawImage(cutoutCanvas, Math.cos(angle) * r, Math.sin(angle) * r);
        }
        ctx.restore();
      }
      ctx.drawImage(cutoutCanvas, 0, 0);
    }

    // Split compare: draw original image on left side
    if (splitCompare && srcRGBARef.current) {
      const splitX = Math.round((splitPos / 100) * width);
      const origCanvas = document.createElement('canvas');
      origCanvas.width = width;
      origCanvas.height = height;
      origCanvas.getContext('2d')!.putImageData(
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

    // Draw SAM points & box overlay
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
  }, [imgSize, refined, bgPreset, customBg, splitCompare, splitPos, samPoints, samBox, refinement.stickerOutlineWidth, refinement.stickerOutlineColor]);

  const handleRunAutoMatte = async () => {
    if (!srcRGBARef.current || !imgSize) return;
    try {
      const mask = await aiMattingClient.runAutoMatte(
        selectedModel,
        srcRGBARef.current,
        imgSize.width,
        imgSize.height,
        setProgress
      );
      setSamPoints([]);
      setSamBox(null);
      pushMaskHistory(mask);
    } catch (err) {
      setProgress({
        status: 'error',
        message: err instanceof Error ? err.message : '自动抠图失败',
      });
    }
  };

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
      pushMaskHistory(combined);
    } catch (err) {
      setProgress({
        status: 'error',
        message: err instanceof Error ? err.message : 'SAM 主体选区失败',
      });
    }
  };

  const getCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return {
      nx,
      ny,
      px: nx * canvas.width,
      py: ny * canvas.height,
    };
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

    if (brushMode === 'sam-point') {
      const label: 1 | 0 = e.button === 2 ? 0 : samLabel;
      const nextPts = [...samPoints, { x: nx, y: ny, label }];
      setSamPoints(nextPts);
      void triggerSamPrompt(nextPts, samBox);
      return;
    }

    if (brushMode === 'sam-box') {
      boxStartRef.current = { x: nx, y: ny };
      setSamBox({ x1: nx, y1: ny, x2: nx, y2: ny });
      return;
    }

    if (brushMode === 'keep' || brushMode === 'erase') {
      isDrawingRef.current = true;
      lastDrawPosRef.current = { x: px, y: py };
      const copy = new Uint8ClampedArray(rawMask);
      paintBrushLine(copy, imgSize.width, imgSize.height, px, py, px, py, brushMode === 'keep' ? 255 : 0);
      workingMaskRef.current = copy;
      setRawMask(copy);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!imgSize) return;
    const { nx, ny, px, py } = getCanvasCoords(e);

    if (brushMode === 'sam-box' && boxStartRef.current) {
      setSamBox({ x1: boxStartRef.current.x, y1: boxStartRef.current.y, x2: nx, y2: ny });
      return;
    }

    if (isDrawingRef.current && workingMaskRef.current && lastDrawPosRef.current) {
      const copy = new Uint8ClampedArray(workingMaskRef.current);
      paintBrushLine(
        copy,
        imgSize.width,
        imgSize.height,
        lastDrawPosRef.current.x,
        lastDrawPosRef.current.y,
        px,
        py,
        brushMode === 'keep' ? 255 : 0
      );
      lastDrawPosRef.current = { x: px, y: py };
      workingMaskRef.current = copy;
      setRawMask(copy);
    }
  };

  const handleCanvasMouseUp = () => {
    if (brushMode === 'sam-box' && boxStartRef.current && samBox) {
      boxStartRef.current = null;
      if (Math.abs(samBox.x2 - samBox.x1) > 0.01 && Math.abs(samBox.y2 - samBox.y1) > 0.01) {
        void triggerSamPrompt(samPoints, samBox);
      }
      return;
    }

    if (isDrawingRef.current && workingMaskRef.current) {
      isDrawingRef.current = false;
      lastDrawPosRef.current = null;
      pushMaskHistory(workingMaskRef.current);
      workingMaskRef.current = null;
    }
  };

  const handleExportPng = () => {
    if (!canvasRef.current) return;
    // Temporarily render without SAM overlay markers for clean export
    const canvas = document.createElement('canvas');
    if (!imgSize || !refined) return;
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
    cutoutCanvas.getContext('2d')!.putImageData(
      new ImageData(new Uint8ClampedArray(refined.rgba), imgSize.width, imgSize.height),
      0,
      0
    );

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
      {/* Left Sidebar: AI Models & SAM Subject Selection */}
      <div className="lg:col-span-3 flex flex-col gap-4 bg-neutral-900/80 border border-neutral-800 rounded-2xl p-4 overflow-y-auto">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            1. 多引擎自动抠图
          </h3>
          <div className="space-y-2">
            {MODEL_OPTIONS.map((m) => (
              <button
                key={m.id}
                onClick={() => setSelectedModel(m.id)}
                className={`w-full text-left p-2.5 rounded-xl border transition ${
                  selectedModel === m.id
                    ? 'bg-indigo-500/15 border-indigo-500/60 text-white'
                    : 'bg-neutral-950/60 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-sm">{m.name}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-indigo-300">
                    {m.tag}
                  </span>
                </div>
                <p className="text-xs text-neutral-400 mt-1">{m.desc}</p>
              </button>
            ))}
          </div>
          <button
            disabled={!imgSize || progress.status === 'loading' || progress.status === 'running'}
            onClick={handleRunAutoMatte}
            className="mt-3 w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium text-white transition flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            一键智能抠图
          </button>
        </div>

        <div className="border-t border-neutral-800 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2 flex items-center gap-1.5">
            <MousePointerClick className="w-3.5 h-3.5 text-sky-400" />
            2. SAM 选主体 (留谁 / 扣谁)
          </h3>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <button
              onClick={() => setBrushMode(brushMode === 'sam-point' ? 'none' : 'sam-point')}
              className={`py-2 px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                brushMode === 'sam-point'
                  ? 'bg-sky-500/20 border-sky-500 text-sky-200'
                  : 'bg-neutral-950/60 border-neutral-800 text-neutral-300 hover:border-neutral-700'
              }`}
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              点选主体
            </button>
            <button
              onClick={() => setBrushMode(brushMode === 'sam-box' ? 'none' : 'sam-box')}
              className={`py-2 px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                brushMode === 'sam-box'
                  ? 'bg-sky-500/20 border-sky-500 text-sky-200'
                  : 'bg-neutral-950/60 border-neutral-800 text-neutral-300 hover:border-neutral-700'
              }`}
            >
              <SquareDashedMousePointer className="w-3.5 h-3.5" />
              框选主体
            </button>
          </div>

          <div className="flex items-center gap-1.5 mb-2">
            <button
              onClick={() => setSamLabel(1)}
              className={`flex-1 py-1.5 rounded-lg text-xs border ${
                samLabel === 1
                  ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                  : 'bg-neutral-950 border-neutral-800 text-neutral-400'
              }`}
            >
              + 保留点
            </button>
            <button
              onClick={() => setSamLabel(0)}
              className={`flex-1 py-1.5 rounded-lg text-xs border ${
                samLabel === 0
                  ? 'bg-rose-500/20 border-rose-500/60 text-rose-300'
                  : 'bg-neutral-950 border-neutral-800 text-neutral-400'
              }`}
            >
              - 排除点
            </button>
          </div>

          <label className="block text-[11px] text-neutral-400 mb-1">选区与当前蒙版运算方式：</label>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'replace', label: '替换' },
                { id: 'union', label: '追加合并' },
                { id: 'subtract', label: '扣除减去' },
              ] as const
            ).map((op) => (
              <button
                key={op.id}
                onClick={() => setSamBooleanMode(op.id)}
                className={`py-1.5 rounded-lg text-xs border ${
                  samBooleanMode === op.id
                    ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400'
                }`}
              >
                {op.label}
              </button>
            ))}
          </div>
          {(samPoints.length > 0 || samBox) && (
            <button
              onClick={() => {
                setSamPoints([]);
                setSamBox(null);
              }}
              className="mt-2 w-full py-1 text-xs text-neutral-400 hover:text-neutral-200 border border-neutral-800 rounded-lg"
            >
              清除 SAM 标记点
            </button>
          )}
        </div>

        <div className="border-t border-neutral-800 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2 flex items-center gap-1.5">
            <Brush className="w-3.5 h-3.5 text-amber-400" />
            3. 画笔人工微调
          </h3>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <button
              onClick={() => setBrushMode(brushMode === 'keep' ? 'none' : 'keep')}
              className={`py-2 px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                brushMode === 'keep'
                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                  : 'bg-neutral-950/60 border-neutral-800 text-neutral-300'
              }`}
            >
              <Brush className="w-3.5 h-3.5" />
              保留画笔
            </button>
            <button
              onClick={() => setBrushMode(brushMode === 'erase' ? 'none' : 'erase')}
              className={`py-2 px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                brushMode === 'erase'
                  ? 'bg-rose-500/20 border-rose-500 text-rose-200'
                  : 'bg-neutral-950/60 border-neutral-800 text-neutral-300'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              擦除画笔
            </button>
          </div>
          <div className="flex items-center justify-between text-xs text-neutral-400 mb-1">
            <span>笔刷大小</span>
            <span>{brushSize}px</span>
          </div>
          <input
            type="range"
            min={4}
            max={100}
            value={brushSize}
            onChange={(e) => setBrushSize(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
          <div className="flex gap-2 mt-2">
            <button
              onClick={handleUndo}
              disabled={historyIdx <= 0}
              className="flex-1 py-1.5 rounded-lg border border-neutral-800 bg-neutral-950 text-xs flex items-center justify-center gap-1 disabled:opacity-30"
            >
              <Undo2 className="w-3.5 h-3.5" /> 撤销
            </button>
            <button
              onClick={handleRedo}
              disabled={historyIdx >= history.length - 1}
              className="flex-1 py-1.5 rounded-lg border border-neutral-800 bg-neutral-950 text-xs flex items-center justify-center gap-1 disabled:opacity-30"
            >
              <Redo2 className="w-3.5 h-3.5" /> 重做
            </button>
          </div>
        </div>
      </div>

      {/* Center Canvas Workspace */}
      <div className="lg:col-span-6 flex flex-col bg-neutral-900/60 border border-neutral-800 rounded-2xl overflow-hidden">
        {/* Top Status & Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-neutral-800 bg-neutral-950/60">
          <div className="flex items-center gap-2 text-xs">
            <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-100 flex items-center gap-1.5 transition">
              <Upload className="w-3.5 h-3.5" />
              <span>上传图片</span>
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
            <span className="text-neutral-400 truncate max-w-[260px]">{progress.message}</span>
            {progress.backend && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] uppercase font-mono">
                {progress.backend}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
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
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-medium text-white flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              导出 PNG
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        {(progress.status === 'loading' || progress.status === 'running') && (
          <div className="h-1 w-full bg-neutral-800">
            <div
              className="h-full bg-indigo-500 transition-all duration-200"
              style={{ width: `${progress.progress ?? 100}%` }}
            />
          </div>
        )}

        {/* Canvas Area */}
        <div
          className="flex-1 relative flex items-center justify-center p-4 bg-checkerboard overflow-hidden min-h-[420px]"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file && file.type.startsWith('image/')) loadImageFile(file);
          }}
        >
          {!imgSize ? (
            <label className="cursor-pointer flex flex-col items-center justify-center p-10 border-2 border-dashed border-neutral-700 hover:border-indigo-500 rounded-2xl bg-neutral-950/70 transition text-center">
              <Upload className="w-10 h-10 text-indigo-400 mb-3" />
              <p className="text-sm font-medium text-neutral-200">点击或拖拽图片到此处开始抠图</p>
              <p className="text-xs text-neutral-500 mt-1">
                支持真人、二次元动漫、电商素材；100% 本地 WebGPU 运算，不上传服务器
              </p>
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
                className={`max-w-full max-h-[65vh] object-contain shadow-2xl rounded-lg ${
                  brushMode !== 'none' ? 'cursor-crosshair' : 'cursor-default'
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

      {/* Right Sidebar: Edge Refinement & Background */}
      <div className="lg:col-span-3 flex flex-col gap-4 bg-neutral-900/80 border border-neutral-800 rounded-2xl p-4 overflow-y-auto">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
            4. 发丝与边缘精修 (实时)
          </h3>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs text-neutral-300 mb-1">
                <span>Guided Filter 边缘吸附</span>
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
              <p className="text-[10px] text-neutral-500">消除 SAM/初抠锯齿，自动贴合原图轮廓</p>
            </div>

            <div>
              <div className="flex justify-between text-xs text-neutral-300 mb-1">
                <span>边缘收缩 / 扩张</span>
                <span className="text-indigo-400">{refinement.morphRadius}px</span>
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
                <span className="text-indigo-400">{refinement.featherRadius}px</span>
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
                <span>去溢色 (防白边/黑边)</span>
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
          </div>
        </div>

        <div className="border-t border-neutral-800 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-purple-400" />
            5. 背景替换与贴纸描边
          </h3>
          <div className="grid grid-cols-3 gap-1.5 mb-3">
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

          <div className="space-y-2">
            <div className="flex justify-between text-xs text-neutral-300">
              <span>贴纸白边描边</span>
              <span className="text-purple-400">{refinement.stickerOutlineWidth}px</span>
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
      </div>
    </div>
  );
};
