import { StartPanel } from './StartPanel';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Brush,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eraser,
  FileDown,
  Layers,
  MousePointerClick,
  Play,
  Redo2,
  RotateCcw,
  Smartphone,
  Sparkles,
  SplitSquareHorizontal,
  SquareDashedMousePointer,
  Trash2,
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
import { solidMatte } from '../utils/solidMatte';
import { applyMaskBoolean, buildRefinedRGBA } from '../utils/maskAlgorithms';

import type { CanvasApplyMode, CanvasApplyPayload } from '../types/canvas';

const BG_PRESETS = [
  { id: 'checker', label: '透明', color: 'transparent' },
  { id: 'white', label: '纯白', color: '#ffffff' },
  { id: 'black', label: '纯黑', color: '#181614' },
  { id: 'id-blue', label: '证件蓝', color: '#438edb' },
  { id: 'id-red', label: '证件红', color: '#d9363e' },
];

function drawCutout(ctx: CanvasRenderingContext2D, cut: HTMLCanvasElement, settings: RefinementSettings) {
  const radius = settings.stickerOutlineWidth;
  if (radius > 0) {
    const outline = document.createElement('canvas');
    outline.width = cut.width;
    outline.height = cut.height;
    const stroke = outline.getContext('2d')!;
    stroke.drawImage(cut, 0, 0);
    stroke.globalCompositeOperation = 'source-in';
    stroke.fillStyle = settings.stickerOutlineColor;
    stroke.fillRect(0, 0, cut.width, cut.height);
    const samples = Math.max(16, Math.ceil(Math.PI * radius));
    for (let i = 0; i < samples; i++) {
      const angle = i * Math.PI * 2 / samples;
      ctx.drawImage(outline, Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
  }
  ctx.drawImage(cut, 0, 0);
}

export interface MattingStudioProps {
  active: boolean;
  externalFile?: { file: File; token: number } | null;
  canReplaceCanvasNode?: boolean;
  onApplyToCanvas?: (payload: CanvasApplyPayload) => void;
  onSendToEditor?: (file: File) => void;
  onSendToRestore: (file: File) => void;
  onSendToMockup?: (file: File) => void;
  onSendToCompress?: (file: File) => void;
}

export const MattingStudio: React.FC<MattingStudioProps> = ({
  active,
  externalFile,
  canReplaceCanvasNode,
  onApplyToCanvas,
  onSendToEditor,
  onSendToRestore,
  onSendToMockup,
  onSendToCompress,
}) => {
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

  const [engine, setEngine] = useState<'ai' | 'solid'>('ai');
  const [tolerance, setTolerance] = useState(30);
  const revision = useRef(0);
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
  const [customBg, setCustomBg] = useState<string>('#645034');
  const [splitCompare, setSplitCompare] = useState<boolean>(false);
  const [splitPos, setSplitPos] = useState<number>(50);
  const [viewZoom, setViewZoom] = useState<number>(1);
  const [viewPan, setViewPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState<boolean>(false);

  const [mattingTab, setMattingTab] = useState<'single' | 'batch'>('single');
  const [batchItems, setBatchItems] = useState<
    Array<{
      id: string;
      file: File;
      originalUrl: string;
      resultUrl?: string;
      resultBlob?: Blob;
      status: 'pending' | 'running' | 'done' | 'error';
      error?: string;
    }>
  >([]);
  const [batchRunning, setBatchRunning] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const isPanningRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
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

  useEffect(() => {
    if (!active || mattingTab !== 'single') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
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
      } else if (e.key === '[') {
        setBrushSize((s) => Math.max(4, s - 4));
      } else if (e.key === ']') {
        setBrushSize((s) => Math.min(120, s + 4));
      } else if (e.code === 'Space' && imgSize) {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === '0' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setViewZoom(1);
        setViewPan({ x: 0, y: 0 });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
        isPanningRef.current = null;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUndo, handleRedo, imgSize, active, mattingTab]);

  const extract = useCallback(async (rgba: Uint8ClampedArray, w: number, h: number,
    progress: (value: ModelProgress) => void) => {
    if (engine === 'solid') {
      const mask = solidMatte(rgba, w, h, tolerance);
      progress({status:'ready', message:'纯色背景已移除'});
      return mask;
    }
    return aiMattingClient.runAutoMatte(rgba, w, h, progress);
  }, [engine, tolerance]);

  const runAutoMatte = useCallback(
    async (rgba: Uint8ClampedArray, w: number, h: number) => {
      const ticket = ++revision.current;
      setProgress({status:'running', message:'正在分析背景…'});
      const startTime = performance.now();
      try {
        const mask = await extract(rgba, w, h, p => { if (ticket === revision.current) setProgress(p); });
        if (ticket !== revision.current) return;
        const elapsed = Math.round(performance.now() - startTime);
        setSamPoints([]);
        setSamBox(null);
        pushMaskHistory(mask, true);
        setMatteDurationMs(elapsed);
      } catch (err) {
        if (ticket !== revision.current) return;
        setProgress({
          status: 'error',
          message: err instanceof Error ? err.message : '抠图失败',
        });
      }
    },
    [pushMaskHistory, extract]
  );

  const loadImageFile = useCallback((file: File) => {
    const ticket = ++revision.current;
    if (!batchRunning) aiMattingClient.cancel();
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (ticket !== revision.current) return URL.revokeObjectURL(url);
      setViewZoom(1);
      setViewPan({ x: 0, y: 0 });
      setSplitCompare(false);
      const maxSide = 2048;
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
    img.onerror = () => {
      URL.revokeObjectURL(url);
      if (ticket === revision.current) setProgress({ status:'error', message:'无法读取图片' });
    };
    img.src = url;
  }, [batchRunning]);

  const lastExternalTokenRef = useRef<number>(0);

  useEffect(() => {
    if (!externalFile || externalFile.token === lastExternalTokenRef.current) return;
    lastExternalTokenRef.current = externalFile.token;
    setMattingTab('single');
    loadImageFile(externalFile.file);
  }, [externalFile, loadImageFile]);

  useEffect(() => {
    if (!active || mattingTab !== 'single') return;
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
  }, [loadImageFile, active, mattingTab]);

  const refined = useMemo(() => {
    if (!srcRGBARef.current || !rawMask || !imgSize) return null;
    if (!hasMatted && !isDrawingRef.current) return { rgba: srcRGBARef.current, refinedMask: rawMask };
    if (isDrawingRef.current) {
      const rgba = new Uint8ClampedArray(srcRGBARef.current);
      for (let i = 0; i < rawMask.length; i++) rgba[i * 4 + 3] *= rawMask[i] / 255;
      return { rgba, refinedMask: rawMask };
    }
    return buildRefinedRGBA(srcRGBARef.current, rawMask, imgSize.width, imgSize.height, {
      morphRadius: refinement.morphRadius,
      guidedFilterRadius: refinement.guidedFilterRadius,
      featherRadius: refinement.featherRadius,
      decontaminate: refinement.decontaminate,
    });
  }, [
    rawMask,
    imgSize,
    hasMatted,
    refinement.morphRadius,
    refinement.guidedFilterRadius,
    refinement.featherRadius,
    refinement.decontaminate,
  ]);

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

      drawCutout(ctx, cutoutCanvas, refinement);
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

      ctx.strokeStyle = '#0d99ff';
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
        ctx.fillStyle = pt.label === 1 ? '#0d99ff' : '#181614';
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
        ctx.strokeStyle = '#0d99ff';
        ctx.lineWidth = Math.max(2, width / 350);
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
      }
    }
  }, [
    mattingTab,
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
    const ticket = ++revision.current;
    try {
      const samMask = await aiMattingClient.runSamPrompt(
        imageKey,
        srcRGBARef.current,
        imgSize.width,
        imgSize.height,
        points,
        box,
        p => { if (ticket === revision.current) setProgress(p); }
      );
      if (ticket !== revision.current) return;
      const combined = applyMaskBoolean(rawMask, samMask, samBooleanMode);
      pushMaskHistory(combined, true);
    } catch (err) {
      if (ticket !== revision.current) return;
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
    if (spacePressed || e.button === 1) {
      isPanningRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: viewPan.x,
        origY: viewPan.y,
      };
      return;
    }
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
    if (isPanningRef.current) {
      const dx = e.clientX - isPanningRef.current.startX;
      const dy = e.clientY - isPanningRef.current.startY;
      setViewPan({
        x: isPanningRef.current.origX + dx,
        y: isPanningRef.current.origY + dy,
      });
      return;
    }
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
    if (isPanningRef.current) {
      isPanningRef.current = null;
      return;
    }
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

  const buildExportBlob = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      if (!imgSize || !refined) {
        resolve(null);
        return;
      }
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
        .putImageData(
          new ImageData(new Uint8ClampedArray(refined.rgba), imgSize.width, imgSize.height),
          0,
          0
        );

      drawCutout(ctx, cutoutCanvas, refinement);
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });

  const handleExportPng = async () => {
    const blob = await buildExportBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cutout-${Date.now()}.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendTo = async (target: 'editor' | 'mockup' | 'compress' | 'restore') => {
    const blob = await buildExportBlob();
    if (!blob) return;
    const file = new File([blob], `cutout-${Date.now()}.png`, { type: 'image/png' });
    if (target === 'editor') return onSendToEditor?.(file);
    if (target === 'restore') return onSendToRestore(file);
    if (target === 'mockup') onSendToMockup?.(file);
    else onSendToCompress?.(file);
  };

  const handleApplyCanvas = async (mode: CanvasApplyMode) => {
    if (!onApplyToCanvas) return;
    const blob = await buildExportBlob();
    if (!blob) return;
    const file = new File([blob], `cutout-${Date.now()}.png`, { type: 'image/png' });
    onApplyToCanvas({ file, mode, tag: 'AI 抠图', title: '抠图结果' });
  };

  const addBatchFiles = (files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imgs.length === 0) return;
    setBatchItems((prev) => [
      ...prev,
      ...imgs.map((file) => ({
        id: crypto.randomUUID(),
        file,
        originalUrl: URL.createObjectURL(file),
        status: 'pending' as const,
      })),
    ]);
  };

  const runBatchMatting = async () => {
    if (batchRunning) return;
    setBatchRunning(true);
    for (const item of batchItems) {
      if (item.status === 'done') continue;
      setBatchItems((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, status: 'running', error: undefined } : p))
      );
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('图片解码失败'));
          el.src = item.originalUrl;
        });
        const maxDim = 2048;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const offCtx = off.getContext('2d')!;
        offCtx.drawImage(img, 0, 0, w, h);
        const rgba = new Uint8ClampedArray(offCtx.getImageData(0, 0, w, h).data);

        const mask = await extract(rgba, w, h, setProgress);
        const refinedRes = buildRefinedRGBA(rgba, mask, w, h, refinement);

        const outCanvas = document.createElement('canvas');
        outCanvas.width = w;
        outCanvas.height = h;
        const outCtx = outCanvas.getContext('2d')!;
        if (bgPreset !== 'checker') {
          const bgColor =
            bgPreset === 'custom'
              ? customBg
              : BG_PRESETS.find((b) => b.id === bgPreset)?.color ?? 'transparent';
          if (bgColor !== 'transparent') {
            outCtx.fillStyle = bgColor;
            outCtx.fillRect(0, 0, w, h);
          }
        }
        const cut = document.createElement('canvas');
        cut.width = w;
        cut.height = h;
        cut.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(refinedRes.rgba), w, h), 0, 0);
        drawCutout(outCtx, cut, refinement);

        const blob = await new Promise<Blob | null>((res) => outCanvas.toBlob((b) => res(b), 'image/png'));
        if (!blob) throw new Error('导出失败');
        const resultUrl = URL.createObjectURL(blob);
        setBatchItems((prev) =>
          prev.map((p) => (p.id === item.id ? { ...p, status: 'done', resultUrl, resultBlob: blob } : p))
        );
      } catch (err) {
        setBatchItems((prev) =>
          prev.map((p) =>
            p.id === item.id
              ? { ...p, status: 'error', error: err instanceof Error ? err.message : '失败' }
              : p
          )
        );
      }
    }
    setBatchRunning(false);
    setProgress({ status: 'ready', message: '批量抠图完成' });
  };

  const downloadBatchZip = async () => {
    const done = batchItems.filter((i) => i.status === 'done' && i.resultBlob);
    if (done.length === 0) return;
    const zip = new JSZip();
    done.forEach((item, idx) => {
      const base = item.file.name.replace(/\.[^.]+$/, '');
      zip.file(`${base}-cutout-${idx + 1}.png`, item.resultBlob!);
    });
    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cutouts-batch-${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!imgSize && !batchItems.length) return <StartPanel title="轻松移除图片背景" multiple paste={mattingTab==="single"}
    steps={mattingTab==='single'?['上传图片','自动抠图或手动选区','导出透明 PNG']:['添加图片','开始批量抠图','打包下载 ZIP']}
    onFiles={files=>{
      if(files.length>1 || mattingTab==='batch') {setMattingTab('batch');addBatchFiles(files)}
      else loadImageFile(files[0])
    }}>
    {progress.status==="error" && <span role="alert">{progress.message}</span>}
    <button aria-pressed={mattingTab==='single'} onClick={()=>setMattingTab('single')}>单张精修</button>
    <button aria-pressed={mattingTab==='batch'} onClick={()=>setMattingTab('batch')}>批量抠图</button>
  </StartPanel>;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      {/* Main Canvas Card */}
      <div className="lg:col-span-8 xl:col-span-9 flex flex-col bg-[#ffffff] border border-[#e6e6e6] rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.06)] overflow-hidden">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#e6e6e6] bg-[#ffffff]">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="flex items-center gap-0.5 bg-[#f5f5f5] p-0.5 rounded-lg border border-[#e6e6e6]">
              <button
                onClick={() => setMattingTab('single')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                  mattingTab === 'single'
                    ? 'bg-[#0d99ff] text-white'
                    : 'text-[#444444] hover:text-[#1e1e1e]'
                }`}
              >
                单张精修
              </button>
              <button
                onClick={() => {setMattingTab('batch'); setMode('auto');}}
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 transition ${
                  mattingTab === 'batch'
                    ? 'bg-[#0d99ff] text-white'
                    : 'text-[#444444] hover:text-[#1e1e1e]'
                }`}
              >
                <Layers className="w-3 h-3" />
                批量抠图
              </button>
            </div>
            {mattingTab === 'single' ? (
              <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-[#f5f5f5] hover:bg-[#e5f4ff] border border-[#e6e6e6] text-[#1e1e1e] font-medium flex items-center gap-1.5 transition">
                <Upload className="w-3.5 h-3.5 text-[#007be5]" />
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
            ) : (
              <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-[#f5f5f5] hover:bg-[#e5f4ff] border border-[#e6e6e6] text-[#1e1e1e] font-medium flex items-center gap-1.5 transition">
                <Upload className="w-3.5 h-3.5 text-[#007be5]" />
                <span>添加多张图片</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) addBatchFiles(e.target.files);
                  }}
                />
              </label>
            )}
            {mattingTab === 'single' && imgSize && (
              <>
                {progress.status === 'loading' || progress.status === 'running' ? (
                  <span className="px-2.5 py-1 rounded-full bg-[#0d99ff]/12 text-[#007be5] font-medium animate-pulse">
                    {progress.message} {typeof progress.progress === 'number' ? `${progress.progress}%` : ''}
                  </span>
                ) : progress.status === 'error' ? (
                  <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-700 font-medium truncate max-w-[240px]">
                    {progress.message}
                  </span>
                ) : hasMatted ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-700/10 text-emerald-700 border border-emerald-700/20 font-medium">
                    <Check className="w-3.5 h-3.5" />
                    已抠图{matteDurationMs !== null ? ` (${(matteDurationMs / 1000).toFixed(1)}s)` : ''}
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-[#e5f4ff] text-[#007be5] border border-[#e6e6e6] font-medium">
                    未抠图（原图）
                  </span>
                )}
              </>
            )}
          </div>

          <div className={mattingTab === 'batch' ? 'hidden' : 'flex flex-wrap items-center gap-2'}>
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              title="撤销上一步 (Ctrl+Z)"
              className="px-2.5 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] text-xs text-[#444444] hover:bg-[#e5f4ff] hover:text-[#1e1e1e] disabled:opacity-35 flex items-center gap-1 transition"
            >
              <Undo2 className="w-3.5 h-3.5" />
              撤销
            </button>
            <button
              onClick={handleRedo}
              disabled={!canRedo}
              title="重做 (Ctrl+Shift+Z)"
              className="p-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] text-[#444444] hover:bg-[#e5f4ff] hover:text-[#1e1e1e] disabled:opacity-35 transition"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setSplitCompare(!splitCompare)}
              disabled={!imgSize}
              className={`px-2.5 py-1.5 rounded-lg text-xs border flex items-center gap-1.5 transition ${
                splitCompare
                  ? 'bg-[#0d99ff] border-[#0d99ff] text-white'
                  : 'border-[#e6e6e6] bg-[#f5f5f5] text-[#444444] hover:bg-[#e5f4ff]'
              }`}
            >
              <SplitSquareHorizontal className="w-3.5 h-3.5" />
              对比
            </button>
            {onSendToEditor && (
              <button
                onClick={() => void handleSendTo('editor')}
                disabled={!imgSize}
                title="直接发送到 PS 专业编辑器"
                className="studio-option disabled:opacity-40 text-[#007be5] font-medium"
              >
                PS 编辑
              </button>
            )}
            <button className="studio-option disabled:opacity-40" disabled={!imgSize} onClick={() => void handleSendTo('restore')}>高清修复</button>
            {onSendToMockup && (
              <button
                onClick={() => void handleSendTo('mockup')}
                disabled={!imgSize}
                title="直接发送到 3D 样机"
                className="px-2.5 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] disabled:opacity-35 text-xs text-[#007be5] font-medium flex items-center gap-1 transition"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">发到样机</span>
              </button>
            )}
            {onSendToCompress && (
              <button
                onClick={() => void handleSendTo('compress')}
                disabled={!imgSize}
                title="直接发送到压缩/转换"
                className="px-2.5 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] disabled:opacity-35 text-xs text-[#007be5] font-medium flex items-center gap-1 transition"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">去压缩</span>
              </button>
            )}
            {onApplyToCanvas && (
              <>
                <button
                  onClick={() => void handleApplyCanvas('new')}
                  disabled={!imgSize}
                  className="btn-tactile-primary px-3 py-1.5 rounded-lg disabled:opacity-35 text-xs font-semibold"
                >
                  放回画布
                </button>
                {canReplaceCanvasNode && (
                  <button
                    onClick={() => void handleApplyCanvas('replace')}
                    disabled={!imgSize}
                    className="studio-option disabled:opacity-40 text-[#007be5] font-medium"
                  >
                    替换原图
                  </button>
                )}
              </>
            )}
            <button
              onClick={handleExportPng}
              disabled={!imgSize}
              className="btn-tactile-dark px-3.5 py-1.5 rounded-lg disabled:opacity-35 text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              导出 PNG
            </button>
          </div>
        </div>

        {(progress.status === 'loading' || progress.status === 'running') && (
          <div className="h-1 w-full bg-[#e5f4ff]">
            <div
              className="h-full bg-[#0d99ff] transition-all duration-200"
              style={{ width: `${progress.progress ?? 100}%` }}
            />
          </div>
        )}

        {/* Inner Media Frame */}
        {mattingTab === 'batch' ? (
          <div
            className="flex-1 p-4 bg-[#f5f5f5]/45 overflow-y-auto min-h-[500px] flex flex-col gap-3"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.length) addBatchFiles(e.dataTransfer.files);
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e6e6e6]">
              <span className="text-xs text-[#444444]">
                已添加 {batchItems.length} 张 · 已完成{' '}
                {batchItems.filter((i) => i.status === 'done').length} 张
              </span>
              <div className="flex items-center gap-2">
                {batchItems.length > 0 && (
                  <button
                    onClick={() => {
                      batchItems.forEach((i) => {
                        URL.revokeObjectURL(i.originalUrl);
                        if (i.resultUrl) URL.revokeObjectURL(i.resultUrl);
                      });
                      setBatchItems([]);
                    }}
                    disabled={batchRunning}
                    className="px-2.5 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] disabled:opacity-40 text-xs text-[#444444]"
                  >
                    清空队列
                  </button>
                )}
                <button
                  onClick={() => void runBatchMatting()}
                  disabled={batchRunning || progress.status === 'loading' || progress.status === 'running' || batchItems.every((i) => i.status === 'done') || batchItems.length === 0}
                  className="px-3 py-1.5 rounded-lg bg-[#0d99ff] hover:bg-[#0d99ff] disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 transition"
                >
                  <Play className="w-3.5 h-3.5" />
                  {batchRunning ? '批量抠图中...' : '开始批量抠图'}
                </button>
                <button
                  onClick={() => void downloadBatchZip()}
                  disabled={!batchItems.some((i) => i.status === 'done')}
                  className="btn-tactile-dark px-3 py-1.5 rounded-lg disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Archive className="w-3.5 h-3.5" />
                  打包 ZIP
                </button>
              </div>
            </div>

            {batchItems.length === 0 ? (
              <label className="flex-1 cursor-pointer flex flex-col items-center justify-center p-12 border border-dashed border-[#e6e6e6] hover:border-[#0d99ff] rounded-xl bg-[#ffffff]/90 transition text-center">
                <Upload className="w-9 h-9 text-[#007be5] mb-3" />
                <p className="text-sm font-medium text-[#1e1e1e]">拖入或点击选择多张图片进行批量自动抠图</p>
                <p className="text-xs text-[#6e6e6e] mt-1">支持 PNG / JPG / WebP，本地 WebGPU 自动队列处理</p>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) addBatchFiles(e.target.files);
                  }}
                />
              </label>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {batchItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#e6e6e6] bg-[#f5f5f5] overflow-hidden flex flex-col"
                  >
                    <div className="h-44 bg-checkerboard relative flex items-center justify-center p-2">
                      <img
                        src={item.resultUrl ?? item.originalUrl}
                        alt={item.file.name}
                        className="max-w-full max-h-full object-contain"
                      />
                      <span
                        className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          item.status === 'done'
                            ? 'bg-emerald-700 text-white'
                            : item.status === 'running'
                              ? 'bg-[#0d99ff] text-white animate-pulse'
                              : item.status === 'error'
                                ? 'bg-rose-600 text-white'
                                : 'bg-[#0d99ff]/70 text-white'
                        }`}
                      >
                        {item.status === 'done'
                          ? '已完成'
                          : item.status === 'running'
                            ? '处理中'
                            : item.status === 'error'
                              ? item.error ?? '失败'
                              : '待处理'}
                      </span>
                    </div>
                    <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs border-t border-[#e6e6e6]">
                      <span className="truncate text-[#1e1e1e] font-medium">{item.file.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.resultUrl && (
                          <a
                            href={item.resultUrl}
                            download={`${item.file.name.replace(/\.[^.]+$/, '')}-cutout.png`}
                            className="p-1 rounded hover:bg-[#e5f4ff] text-[#007be5]"
                            title="下载单张"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          onClick={() => {
                            URL.revokeObjectURL(item.originalUrl);
                            if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
                            setBatchItems((prev) => prev.filter((p) => p.id !== item.id));
                          }}
                          disabled={batchRunning}
                          className="p-1 rounded hover:bg-[#e5f4ff] text-[#6e6e6e] hover:text-rose-600 disabled:opacity-40"
                          title="移除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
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
            <label className="cursor-pointer flex flex-col items-center justify-center p-12 border border-dashed border-[#e6e6e6] hover:border-[#0d99ff] rounded-xl bg-[#ffffff]/90 transition text-center shadow-sm">
              <Upload className="w-9 h-9 text-[#007be5] mb-3" />
              <p className="text-sm font-medium text-[#1e1e1e]">拖入图片、点击上传或 Ctrl+V 粘贴</p>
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
                onPointerDown={e => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  handleCanvasMouseDown(e);
                }}
                onPointerMove={handleCanvasMouseMove}
                onPointerUp={handleCanvasMouseUp}
                onPointerCancel={handleCanvasMouseUp}
                onWheel={(e) => {
                  e.preventDefault();
                  const delta = e.deltaY < 0 ? 1.1 : 0.9;
                  setViewZoom((z) => Math.min(4, Math.max(0.5, Number((z * delta).toFixed(2)))));
                }}
                style={{
                  transform: `translate(${viewPan.x}px, ${viewPan.y}px) scale(${viewZoom})`,
                  transformOrigin: 'center center', touchAction: mode === 'auto' ? 'auto' : 'none',
                }}
                className={`max-w-full max-h-[72vh] object-contain shadow-[0_8px_30px_rgba(24,22,20,0.12)] rounded-lg border border-[#e6e6e6] ${
                  spacePressed
                    ? 'cursor-grab active:cursor-grabbing'
                    : mode !== 'auto'
                      ? 'cursor-crosshair'
                      : 'cursor-default'
                }`}
              />
              {(viewZoom !== 1 || viewPan.x !== 0 || viewPan.y !== 0) && (
                <button
                  onClick={() => {
                    setViewZoom(1);
                    setViewPan({ x: 0, y: 0 });
                  }}
                  className="mt-2 px-2.5 py-1 rounded-full bg-[#ffffff]/90 border border-[#e6e6e6] text-[11px] text-[#444444] hover:text-[#1e1e1e] shadow-xs"
                >
                  缩放 {Math.round(viewZoom * 100)}% · 点击重置 (Cmd+0)
                </button>
              )}
              {splitCompare && (
                <div className="mt-3 w-64 flex items-center gap-2 bg-[#ffffff]/95 px-3 py-1.5 rounded-full border border-[#e6e6e6] shadow-xs">
                  <span className="text-[10px] text-[#444444]">原图</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={splitPos}
                    onChange={(e) => setSplitPos(Number(e.target.value))}
                    className="flex-1 accent-[#0d99ff]"
                  />
                  <span className="text-[10px] text-[#444444]">抠图</span>
                </div>
              )}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Right Rail Control Panel */}
      <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4 bg-[#ffffff] border border-[#e6e6e6] rounded-xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] overflow-y-auto">
        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 bg-[#f5f5f5] p-1 rounded-xl border border-[#e6e6e6]">
          <button
            onClick={() => setMode('auto')}
            className={`py-2 rounded-lg text-xs font-medium flex flex-col items-center gap-1 transition ${
              mode === 'auto'
                ? 'bg-[#ffffff] text-[#1e1e1e] border border-[#e6e6e6] shadow-sm'
                : 'text-[#6e6e6e] hover:text-[#444444]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#007be5]" />
            智能抠图
          </button>
          <button
            onClick={() => setMode('sam')}
            className={`py-2 rounded-lg text-xs font-medium flex flex-col items-center gap-1 transition ${
              mode === 'sam'
                ? 'bg-[#ffffff] text-[#1e1e1e] border border-[#e6e6e6] shadow-sm'
                : 'text-[#6e6e6e] hover:text-[#444444]'
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5 text-[#007be5]" />
            主体选区
          </button>
          <button
            onClick={() => setMode('brush')}
            className={`py-2 rounded-lg text-xs font-medium flex flex-col items-center gap-1 transition ${
              mode === 'brush'
                ? 'bg-[#ffffff] text-[#1e1e1e] border border-[#e6e6e6] shadow-sm'
                : 'text-[#6e6e6e] hover:text-[#444444]'
            }`}
          >
            <Brush className="w-3.5 h-3.5 text-[#007be5]" />
            画笔微调
          </button>
        </div>

        {/* Mode Controls */}
        {mode === 'auto' && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button className="studio-option" disabled={batchRunning} aria-pressed={engine==='ai'} onClick={()=>setEngine('ai')}>AI 识别</button>
              <button className="studio-option" disabled={batchRunning} aria-pressed={engine==='solid'} onClick={()=>setEngine('solid')}>纯色去底</button>
            </div>
            {engine === 'solid' ? (
              <label className="block text-xs text-[#007be5]">背景容差 · {tolerance}
                <input type="range" min={1} max={130} value={tolerance} disabled={batchRunning}
                  onChange={e=>setTolerance(+e.target.value)} className="accent-[#0d99ff] w-full my-1"/>
                从边缘移除相近底色，适合白底商品和图标。
              </label>
            ) : <p className="text-xs text-[#007be5] leading-5">首次使用需下载模型。纯色背景可直接用「纯色去底」。</p>}
            {progress.status === 'error' && <p role="alert" className="text-xs text-rose-700 break-all">{progress.message}</p>}
            {mattingTab === 'single' && <button
              disabled={!imgSize || progress.status === 'loading' || progress.status === 'running'}
              onClick={() => {
                if (srcRGBARef.current && imgSize) {
                  void runAutoMatte(srcRGBARef.current, imgSize.width, imgSize.height);
                }
              }}
              className="btn-tactile-primary w-full py-2.5 rounded-xl disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {progress.status === 'loading' || progress.status === 'running'
                ? '抠图中...'
                : hasMatted
                  ? '重新抠图'
                  : '一键抠图'}
            </button>}
            {(progress.status === 'running' || progress.status === 'loading') && !batchRunning &&
              <button className="studio-option w-full" onClick={() => {
                revision.current++;
                aiMattingClient.cancel();
                setProgress({status:'idle',message:''});
              }}>取消处理</button>}
            <button
              disabled={!imgSize || !hasMatted}
              onClick={() => {
                if (imgSize) {
                  pushMaskHistory(new Uint8ClampedArray(imgSize.width * imgSize.height).fill(255), false);
                  setMatteDurationMs(null);
                  setProgress({ status: 'idle', message: '' });
                }
              }}
              className="w-full py-1.5 rounded-xl border border-[#e6e6e6] bg-[#f5f5f5] text-xs text-[#444444] hover:bg-[#e5f4ff] hover:text-[#1e1e1e] disabled:opacity-35 flex items-center justify-center gap-1.5 transition"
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
                      ? 'bg-[#f5f5f5] border-[#0d99ff] text-[#1e1e1e] font-medium shadow-sm'
                      : 'bg-[#f5f5f5]/60 border-[#e6e6e6] text-[#444444] hover:bg-[#e5f4ff]'
                  }`}
                >
                  {op.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setSamTool('point')}
                className={`py-1.5 rounded-lg text-xs border flex items-center justify-center gap-1 transition ${
                  samTool === 'point'
                    ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#007be5] font-medium'
                    : 'border-[#e6e6e6] bg-[#f5f5f5]/60 text-[#444444]'
                }`}
              >
                <MousePointerClick className="w-3.5 h-3.5" /> 点选
              </button>
              <button
                onClick={() => setSamTool('box')}
                className={`py-1.5 rounded-lg text-xs border flex items-center justify-center gap-1 transition ${
                  samTool === 'box'
                    ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#007be5] font-medium'
                    : 'border-[#e6e6e6] bg-[#f5f5f5]/60 text-[#444444]'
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
                className="w-full py-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] text-xs text-[#444444] hover:text-[#1e1e1e]"
              >
                清除标记
              </button>
            )}
          </div>
        )}

        {mode === 'brush' && (
          <div className="space-y-3 bg-[#f5f5f5] border border-[#e6e6e6] rounded-xl p-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setBrushTool('keep')}
                className={`py-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                  brushTool === 'keep'
                    ? 'bg-[#0d99ff] border-[#0d99ff] text-white'
                    : 'bg-[#ffffff] border-[#e6e6e6] text-[#444444] hover:bg-[#e5f4ff]'
                }`}
              >
                <Brush className="w-3.5 h-3.5" /> 涂抹保留
              </button>
              <button
                onClick={() => setBrushTool('erase')}
                className={`py-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                  brushTool === 'erase'
                    ? 'bg-[#0d99ff] border-[#0d99ff] text-white'
                    : 'bg-[#ffffff] border-[#e6e6e6] text-[#444444] hover:bg-[#e5f4ff]'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" /> 涂抹擦除
              </button>
            </div>
            <div>
              <div className="flex justify-between text-xs text-[#444444] mb-1">
                <span>画笔粗细</span>
                <span className="font-mono text-[#007be5]">{brushSize}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={100}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-full accent-[#0d99ff]"
              />
            </div>
            <div className="flex gap-2 pt-1">
              <button
                onClick={handleUndo}
                disabled={!canUndo}
                className="flex-1 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#ffffff] text-xs text-[#1e1e1e] hover:bg-[#e5f4ff] flex items-center justify-center gap-1 disabled:opacity-35 transition"
              >
                <Undo2 className="w-3.5 h-3.5" /> 撤销上一步
              </button>
              <button
                onClick={handleRedo}
                disabled={!canRedo}
                className="flex-1 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#ffffff] text-xs text-[#1e1e1e] hover:bg-[#e5f4ff] flex items-center justify-center gap-1 disabled:opacity-35 transition"
              >
                <Redo2 className="w-3.5 h-3.5" /> 重做
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-1">
          {([['发丝', 3, 0, 0, 27], ['商品', 1, -1, 0, 60], ['柔边', 2, 0, 1, 38]] as const).map(
            ([label, guidedFilterRadius, morphRadius, featherRadius, decontaminate]) =>
              <button key={label} className="studio-option" onClick={()=>setRefinement(r=>({
                ...r, guidedFilterRadius, morphRadius, featherRadius, decontaminate,
              }))}>{label}</button>)}
        </div>
        {/* Edge Refinement */}
        <div className="border-t border-[#e6e6e6] pt-3 space-y-3">
          <div>
            <div className="flex justify-between text-xs text-[#444444] mb-1">
              <span>边缘贴合</span>
              <span className="font-mono text-[#007be5]">{refinement.guidedFilterRadius}</span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              value={refinement.guidedFilterRadius}
              onChange={(e) =>
                setRefinement((r) => ({ ...r, guidedFilterRadius: Number(e.target.value) }))
              }
              className="w-full accent-[#0d99ff]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-[#444444] mb-1">
              <span>消除白边 / 溢色</span>
              <span className="font-mono text-[#007be5]">{refinement.decontaminate}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={refinement.decontaminate}
              onChange={(e) =>
                setRefinement((r) => ({ ...r, decontaminate: Number(e.target.value) }))
              }
              className="w-full accent-[#0d99ff]"
            />
          </div>

          <button
            onClick={() => setShowMoreRefine(!showMoreRefine)}
            className="w-full py-1.5 text-xs text-[#007be5] hover:text-[#1e1e1e] flex items-center justify-between transition"
          >
            <span>更多边缘与贴纸描边设置</span>
            {showMoreRefine ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showMoreRefine && (
            <div className="space-y-3 pt-2 border-t border-[#e6e6e6]">
              <div>
                <div className="flex justify-between text-xs text-[#444444] mb-1">
                  <span>边缘收缩 / 扩张</span>
                  <span className="font-mono text-[#007be5]">{refinement.morphRadius}px</span>
                </div>
                <input
                  type="range"
                  min={-8}
                  max={8}
                  value={refinement.morphRadius}
                  onChange={(e) =>
                    setRefinement((r) => ({ ...r, morphRadius: Number(e.target.value) }))
                  }
                  className="w-full accent-[#0d99ff]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#444444] mb-1">
                  <span>边缘羽化</span>
                  <span className="font-mono text-[#007be5]">{refinement.featherRadius}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={refinement.featherRadius}
                  onChange={(e) =>
                    setRefinement((r) => ({ ...r, featherRadius: Number(e.target.value) }))
                  }
                  className="w-full accent-[#0d99ff]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#444444] mb-1">
                  <span>贴纸描边</span>
                  <span className="font-mono text-[#007be5]">{refinement.stickerOutlineWidth}px</span>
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
                    className="flex-1 accent-[#0d99ff]"
                  />
                  <input
                    type="color"
                    value={refinement.stickerOutlineColor}
                    onChange={(e) =>
                      setRefinement((r) => ({ ...r, stickerOutlineColor: e.target.value }))
                    }
                    className="w-6 h-6 rounded bg-transparent border border-[#e6e6e6] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Background Presets */}
        <div className="border-t border-[#e6e6e6] pt-3">
          <div className="text-xs text-[#444444] mb-2">预览 / 导出背景</div>
          <div className="grid grid-cols-3 gap-1.5">
            {BG_PRESETS.map((b) => (
              <button
                key={b.id}
                onClick={() => setBgPreset(b.id)}
                className={`py-1.5 px-2 rounded-lg text-xs border flex items-center justify-center gap-1.5 transition ${
                  bgPreset === b.id
                    ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#1e1e1e] font-medium shadow-sm'
                    : 'border-[#e6e6e6] bg-[#f5f5f5]/60 text-[#444444] hover:bg-[#e5f4ff]'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full border border-[#e6e6e6]"
                  style={{
                    background:
                      b.id === 'checker'
                        ? 'repeating-conic-gradient(#d5ccbf 0% 25%, #f3f0ec 0% 50%) 50% / 8px 8px'
                        : b.color,
                  }}
                />
                {b.label}
              </button>
            ))}
            <label
              onClick={() => setBgPreset('custom')}
              className={`cursor-pointer py-1.5 px-2 rounded-lg text-xs border flex items-center justify-center gap-1 transition ${
                bgPreset === 'custom'
                  ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#1e1e1e] font-medium shadow-sm'
                  : 'border-[#e6e6e6] bg-[#f5f5f5]/60 text-[#444444] hover:bg-[#e5f4ff]'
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
