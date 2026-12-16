import { StartPanel } from './StartPanel';
import { PsEditorStudio } from './PsEditorStudio';
import React, { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  ArrowUp,
  Check,
  Crop,
  Download,
  FileDown,
  FlipHorizontal,
  FlipVertical,
  Grid2x2,
  Layers,
  Palette,
  RotateCw,
  Smartphone,
  Stamp,
  Trash2,
  Upload,
} from 'lucide-react';
import type { PsEditorIncoming, PsEditorLoadMode } from '../utils/psEditorBridge';
import type { CanvasApplyMode, CanvasApplyPayload } from '../types/canvas';

export interface QuickToolkitProps {
  active?: boolean;
  initialTab?: ToolTab;
  modalMode?: boolean;
  externalFile?: PsEditorIncoming | null;
  externalSingleFile?: { file: File; token: number } | null;
  externalCollageFiles?: { files: File[]; token: number } | null;
  canReplaceCanvasNode?: boolean;
  onApplyToCanvas?: (payload: CanvasApplyPayload) => void;
  onSendToMatting?: (file: File) => void;
  onSendToRestore: (file: File) => void;
  onSendToMockup?: (file: File) => void;
  onSendToCompress?: (file: File) => void;
}

type ToolTab = 'ps' | 'single' | 'collage' | 'icons';
type CropRatioId = 'original' | '1:1' | '4:3' | '16:9' | '9:16';

const CROP_RATIOS: Array<{ id: CropRatioId; label: string; ratio: number | null }> = [
  { id: 'original', label: '原比例', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

function extractDominantColors(img: HTMLImageElement, count = 5): string[] {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, 48, 48);
  const data = ctx.getImageData(0, 0, 48, 48).data;
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = Math.round(data[i] / 32) * 32;
    const g = Math.round(data[i + 1] / 32) * 32;
    const b = Math.round(data[i + 2] / 32) * 32;
    const key = `${r},${g},${b}`;
    const entry = buckets.get(key);
    if (entry) {
      entry.count += 1;
      entry.r += data[i];
      entry.g += data[i + 1];
      entry.b += data[i + 2];
    } else {
      buckets.set(key, { count: 1, r: data[i], g: data[i + 1], b: data[i + 2] });
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, count)
    .map((b) => {
      const hex = (n: number) =>
        Math.min(255, Math.round(n / b.count))
          .toString(16)
          .padStart(2, '0');
      return `#${hex(b.r)}${hex(b.g)}${hex(b.b)}`;
    });
}

async function buildIcoFromPngs(
  entries: Array<{ size: number; data: Uint8Array }>
): Promise<Blob> {
  const headerSize = 6 + entries.length * 16;
  const totalBytes = headerSize + entries.reduce((sum, e) => sum + e.data.byteLength, 0);
  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  // ICO header: reserved(0), type(1=ICO), count
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, entries.length, true);

  let offset = headerSize;
  entries.forEach((entry, idx) => {
    const dir = 6 + idx * 16;
    out[dir] = entry.size >= 256 ? 0 : entry.size;
    out[dir + 1] = entry.size >= 256 ? 0 : entry.size;
    out[dir + 2] = 0;
    out[dir + 3] = 0;
    view.setUint16(dir + 4, 1, true); // color planes
    view.setUint16(dir + 6, 32, true); // bpp
    view.setUint32(dir + 8, entry.data.byteLength, true);
    view.setUint32(dir + 12, offset, true);
    out.set(entry.data, offset);
    offset += entry.data.byteLength;
  });

  return new Blob([buf], { type: 'image/x-icon' });
}

export const QuickToolkit: React.FC<QuickToolkitProps> = ({
  active = true,
  initialTab,
  modalMode = false,
  externalFile,
  externalSingleFile,
  externalCollageFiles,
  canReplaceCanvasNode,
  onApplyToCanvas,
  onSendToMatting,
  onSendToRestore,
  onSendToMockup,
  onSendToCompress,
}) => {
  const [toolTab, setToolTab] = useState<ToolTab>(
    initialTab ?? (modalMode ? 'single' : 'ps')
  );
  const [psMounted, setPsMounted] = useState<boolean>(() => !modalMode && (initialTab ?? 'ps') === 'ps');
  const [localPsIncoming, setLocalPsIncoming] = useState<PsEditorIncoming | null>(null);
  const lastExternalTokenRef = useRef<number>(0);
  const lastSingleTokenRef = useRef<number>(0);
  const lastCollageTokenRef = useRef<number>(0);

  useEffect(() => {
    if (!modalMode && externalFile && externalFile.token !== lastExternalTokenRef.current) {
      lastExternalTokenRef.current = externalFile.token;
      setLocalPsIncoming(externalFile);
      setPsMounted(true);
      setToolTab('ps');
    }
  }, [externalFile, modalMode]);

  useEffect(() => {
    if (!modalMode && toolTab === 'ps' && !psMounted) {
      setPsMounted(true);
    }
  }, [toolTab, psMounted, modalMode]);

  // --- Single Image Editor State ---
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [flipH, setFlipH] = useState<boolean>(false);
  const [flipV, setFlipV] = useState<boolean>(false);
  const [cropRatio, setCropRatio] = useState<CropRatioId>('original');
  const [cornerRadiusPct, setCornerRadiusPct] = useState<number>(0);
  const [watermarkText, setWatermarkText] = useState<string>('');
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(0.35);
  const [mosaicMode, setMosaicMode] = useState<boolean>(false);
  const [palette, setPalette] = useState<string[]>([]);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isPaintingMosaicRef = useRef<boolean>(false);
  // Store brush paths in source-image coordinates so transformations preserve redactions.
  type Point = { x: number; y: number };
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [outputSize, setOutputSize] = useState('');
  const mosaicTexture = React.useMemo(() => {
    if (!imgEl) return null;
    const small = document.createElement('canvas');
    const step = Math.max(8, Math.round(Math.min(imgEl.width, imgEl.height) / 48));
    small.width = Math.ceil(imgEl.width / step);
    small.height = Math.ceil(imgEl.height / step);
    const ctx = small.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imgEl, 0, 0, small.width, small.height);
    return small;
  }, [imgEl]);

  // --- Collage State ---
  const [collageImgs, setCollageImgs] = useState<
    Array<{ id: string; url: string; img: HTMLImageElement; name: string }>
  >([]);
  const [collageLayout, setCollageLayout] = useState<'horizontal' | 'vertical' | 'grid2' | 'grid3'>(
    'grid2'
  );
  const [collageGap, setCollageGap] = useState<number>(12);
  const [collageBg, setCollageBg] = useState<string>('#ffffff');
  const collageCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // --- Icon Pack State ---
  const [iconImg, setIconImg] = useState<HTMLImageElement | null>(null);
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const [iconRadiusPct, setIconRadiusPct] = useState<number>(22);
  const [iconBuilding, setIconBuilding] = useState<boolean>(false);

  const loadIconFile = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setIconImg(img);
      setIconUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    };
    img.src = url;
  };

  const loadFile = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      setImgEl(img);
      setRotation(0);
      setFlipH(false);
      setFlipV(false);
      setCropRatio('original');
      setCornerRadiusPct(0);
      setPalette(extractDominantColors(img));
      setStrokes([]);
      setMosaicMode(false);
      setWatermarkText('');
    };
    img.src = url;
  };

  useEffect(() => {
    if (toolTab !== 'single' || !imgEl || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d')!;
    const rad = (rotation * Math.PI) / 180;
    const swap = rotation % 180 !== 0;
    const rotW = swap ? imgEl.height : imgEl.width;
    const rotH = swap ? imgEl.width : imgEl.height;

    const targetRatio = CROP_RATIOS.find((r) => r.id === cropRatio)?.ratio ?? null;
    let outW = rotW;
    let outH = rotH;
    if (targetRatio !== null) {
      if (rotW / rotH > targetRatio) {
        outW = Math.round(rotH * targetRatio);
        outH = rotH;
      } else {
        outW = rotW;
        outH = Math.round(rotW / targetRatio);
      }
    }

    outW = Math.max(1, outW);
    outH = Math.max(1, outH);
    setOutputSize(outW + ' × ' + outH + ' px');
    canvas.width = outW;
    canvas.height = outH;
    ctx.clearRect(0, 0, outW, outH);

    ctx.save();
    if (cornerRadiusPct > 0) {
      const r = (Math.min(outW, outH) / 2) * (cornerRadiusPct / 50);
      ctx.beginPath();
      ctx.roundRect(0, 0, outW, outH, r);
      ctx.clip();
    }

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate(rad);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(imgEl, -imgEl.width / 2, -imgEl.height / 2);
    if (mosaicTexture && strokes.length) {
      ctx.translate(-imgEl.width / 2, -imgEl.height / 2);
      const radius = Math.max(4, Math.min(imgEl.width, imgEl.height) * 0.055);
      ctx.beginPath();
      for (const path of strokes) {
        for (const [i, p] of path.entries()) {
          const last = path[i-1] ?? p;
          const steps = Math.max(1, Math.ceil(Math.hypot(p.x-last.x, p.y-last.y) * 2 / radius));
          for (let j = 1; j <= steps; j++) {
            const x = last.x + (p.x-last.x)*j/steps, y = last.y + (p.y-last.y)*j/steps;
            ctx.moveTo(x + radius, y);
            ctx.arc(x, y, radius, 0, 2*Math.PI);
          }
        }
      }
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(mosaicTexture, 0, 0, imgEl.width, imgEl.height);
    }
    ctx.restore();

    if (watermarkText.trim()) {
      ctx.save();
      ctx.globalAlpha = watermarkOpacity;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 2;
      const fontSize = Math.max(18, Math.round(Math.min(outW, outH) * 0.045));
      ctx.font = `600 ${fontSize}px sans-serif`;
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate(-Math.PI / 6);
      const stepX = fontSize * 8;
      const stepY = fontSize * 4;
      for (let y = -outH; y < outH; y += stepY) {
        for (let x = -outW; x < outW; x += stepX) {
          ctx.strokeText(watermarkText, x, y);
          ctx.fillText(watermarkText, x, y);
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }, [toolTab, imgEl, rotation, flipH, flipV, cropRatio, cornerRadiusPct, watermarkText, watermarkOpacity, strokes, mosaicTexture]);

  // Render Collage preview
  useEffect(() => {
    if (toolTab !== 'collage' || collageImgs.length === 0 || !collageCanvasRef.current) return;
    const canvas = collageCanvasRef.current;
    const ctx = canvas.getContext('2d')!;
    const gap = collageGap;
    const cellSize = 600;

    let w = cellSize;
    let h = cellSize;
    if (collageLayout === 'horizontal') {
      w = collageImgs.reduce(
        (acc, it) => acc + Math.round((it.img.width / it.img.height) * cellSize),
        0
      ) + gap * Math.max(0, collageImgs.length - 1);
      h = cellSize;
    } else if (collageLayout === 'vertical') {
      w = cellSize;
      h = collageImgs.reduce(
        (acc, it) => acc + Math.round((it.img.height / it.img.width) * cellSize),
        0
      ) + gap * Math.max(0, collageImgs.length - 1);
    } else {
      const cols = collageLayout === 'grid2' ? 2 : 3;
      const rows = Math.ceil(collageImgs.length / cols);
      w = cols * cellSize + gap * (cols - 1);
      h = rows * cellSize + gap * (rows - 1);
    }

    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    ctx.clearRect(0, 0, w, h);
    if (collageBg !== 'transparent') {
      ctx.fillStyle = collageBg;
      ctx.fillRect(0, 0, w, h);
    }

    if (collageLayout === 'horizontal') {
      let x = 0;
      for (const it of collageImgs) {
        const iw = Math.round((it.img.width / it.img.height) * cellSize);
        ctx.drawImage(it.img, x, 0, iw, cellSize);
        x += iw + gap;
      }
    } else if (collageLayout === 'vertical') {
      let y = 0;
      for (const it of collageImgs) {
        const ih = Math.round((it.img.height / it.img.width) * cellSize);
        ctx.drawImage(it.img, 0, y, cellSize, ih);
        y += ih + gap;
      }
    } else {
      const cols = collageLayout === 'grid2' ? 2 : 3;
      collageImgs.forEach((it, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = col * (cellSize + gap);
        const cy = row * (cellSize + gap);
        // Center-crop cover into square cell
        const aspect = it.img.width / it.img.height;
        let sx = 0;
        let sy = 0;
        let sw = it.img.width;
        let sh = it.img.height;
        if (aspect > 1) {
          sw = it.img.height;
          sx = (it.img.width - sw) / 2;
        } else {
          sh = it.img.width;
          sy = (it.img.height - sh) / 2;
        }
        ctx.drawImage(it.img, sx, sy, sw, sh, cx, cy, cellSize, cellSize);
      });
    }
  }, [toolTab, collageImgs, collageLayout, collageGap, collageBg]);

  const paintMosaicAt = (e: React.PointerEvent<HTMLCanvasElement>, start = false) => {
    if (!mosaicMode || !imgEl) return;
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const matrix = new DOMMatrix().translate(canvas.width / 2, canvas.height / 2)
      .rotate(rotation).scale(flipH ? -1 : 1, flipV ? -1 : 1)
      .translate(-imgEl.width / 2, -imgEl.height / 2);
    const {x,y} = matrix.inverse().transformPoint({
      x: (e.clientX - rect.left) / rect.width * canvas.width,
      y: (e.clientY - rect.top) / rect.height * canvas.height,
    });
    setStrokes(prev => start || !prev.length ? [...prev, [{x,y}]]
      : [...prev.slice(0,-1), [...prev[prev.length - 1], {x,y}]]);
  };

  const getActiveCanvas = () =>
    toolTab === 'collage' ? collageCanvasRef.current : canvasRef.current;

  const handleDownload = () => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${toolTab === 'collage' ? 'collage' : 'edited'}-${Date.now()}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  const handleSendTo = (target: 'ps' | 'mockup' | 'compress' | 'restore', mode: PsEditorLoadMode = 'replace') => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `edited-${Date.now()}.png`, { type: 'image/png' });
      if (target === 'ps') {
        setLocalPsIncoming({ file, mode, token: Date.now() });
        setPsMounted(true);
        setToolTab('ps');
        return;
      }
      if (target === 'restore') return onSendToRestore(file);
      if (target === 'mockup') onSendToMockup?.(file);
      else onSendToCompress?.(file);
    }, 'image/png');
  };

  const addCollageFiles = (files: FileList | File[]) => {
    Array.from(files)
      .filter((f) => f.type.startsWith('image/'))
      .forEach((file) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          setCollageImgs((prev) => [
            ...prev,
            { id: crypto.randomUUID(), url, img, name: file.name },
          ]);
        };
        img.src = url;
      });
  };

  useEffect(() => {
    if (externalSingleFile && externalSingleFile.token !== lastSingleTokenRef.current) {
      lastSingleTokenRef.current = externalSingleFile.token;
      setToolTab('single');
      loadFile(externalSingleFile.file);
    }
  }, [externalSingleFile]);

  useEffect(() => {
    if (externalCollageFiles?.files?.length && externalCollageFiles.token !== lastCollageTokenRef.current) {
      lastCollageTokenRef.current = externalCollageFiles.token;
      setToolTab('collage');
      addCollageFiles(externalCollageFiles.files);
    }
  }, [externalCollageFiles]);

  const handleApplyToCanvas = (mode: CanvasApplyMode) => {
    if (!onApplyToCanvas) return;
    const canvas = getActiveCanvas();
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const isCollage = toolTab === 'collage';
      const file = new File([blob], `${isCollage ? 'collage' : 'edited'}-${Date.now()}.png`, {
        type: 'image/png',
      });
      onApplyToCanvas({
        file,
        mode,
        tag: isCollage ? '多图拼接' : '快捷精修',
        title: isCollage ? '多图拼接' : '快捷精修',
      });
    }, 'image/png');
  };

  const handleExportIconBundle = async () => {
    if (!iconImg || iconBuilding) return;
    setIconBuilding(true);
    try {
      const sizes = [16, 32, 48, 180, 192, 512];
      const zip = new JSZip();
      const icoEntries: Array<{ size: number; data: Uint8Array }> = [];

      for (const sz of sizes) {
        const c = document.createElement('canvas');
        c.width = sz;
        c.height = sz;
        const ctx = c.getContext('2d')!;
        const r = (sz / 2) * (iconRadiusPct / 50);
        if (r > 0) {
          ctx.beginPath();
          ctx.roundRect(0, 0, sz, sz, r);
          ctx.clip();
        }
        // Center-crop cover into square icon
        const aspect = iconImg.width / iconImg.height;
        let sx = 0;
        let sy = 0;
        let sw = iconImg.width;
        let sh = iconImg.height;
        if (aspect > 1) {
          sw = iconImg.height;
          sx = (iconImg.width - sw) / 2;
        } else {
          sh = iconImg.width;
          sy = (iconImg.height - sh) / 2;
        }
        ctx.drawImage(iconImg, sx, sy, sw, sh, 0, 0, sz, sz);
        const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        zip.file(`icon-${sz}x${sz}.png`, bytes);
        if (sz <= 48) {
          icoEntries.push({ size: sz, data: bytes });
        }
      }

      const icoBlob = await buildIcoFromPngs(icoEntries);
      zip.file('favicon.ico', icoBlob);
      const out = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(out);
      const a = document.createElement('a');
      a.href = url;
      a.download = `icons-bundle-${Date.now()}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIconBuilding(false);
    }
  };

  const toolTabs = (
    modalMode
      ? [
          { id: 'single', label: '快捷精修' },
          { id: 'collage', label: '多图拼接' },
          { id: 'icons', label: '图标生成' },
        ]
      : [
          { id: 'ps', label: 'PS 专业编辑' },
          { id: 'single', label: '快捷精修' },
          { id: 'collage', label: '多图拼接' },
          { id: 'icons', label: '图标生成' },
        ]
  ) as ReadonlyArray<{ id: ToolTab; label: string }>;

  const renderModeBar = () => (
    <div className="inline-flex flex-wrap items-center gap-1 bg-[#ffffff] p-1 rounded-xl border border-[#e2e3ec] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      {toolTabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => setToolTab(t.id)}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
            toolTab === t.id
              ? 'bg-[#635bdf] text-white shadow-sm'
              : 'text-[#45485f] hover:text-[#202132] hover:bg-[#f8f8fc]'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );

  const showQuickStartPanel =
    toolTab !== 'ps' &&
    ((toolTab === 'single' && !imgEl) ||
      (toolTab === 'collage' && !collageImgs.length) ||
      (toolTab === 'icons' && !iconImg));

  return (
    <div className="space-y-3 h-full">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {renderModeBar()}
        {toolTab === 'ps' && (
          <span className="text-[11px] text-[#676b82]">
            内置开源 PS 引擎（miniPaint · MIT）：多图层 / 混合模式 / 魔棒 / 克隆图章 / 30+ 滤镜 / 本地处理
          </span>
        )}
      </div>

      {psMounted && (
        <div className={toolTab === 'ps' ? 'block' : 'hidden'}>
          <PsEditorStudio
            active={active && toolTab === 'ps'}
            externalFile={localPsIncoming}
            onSendToMatting={onSendToMatting}
            onSendToRestore={onSendToRestore}
            onSendToMockup={onSendToMockup}
            onSendToCompress={onSendToCompress}
          />
        </div>
      )}

      {showQuickStartPanel ? (
        <StartPanel
          title="图片编辑工具"
          multiple={toolTab === 'collage'}
          steps={[
            '选择工具',
            toolTab === 'single'
              ? '上传并裁剪、加水印或打码'
              : toolTab === 'collage'
                ? '添加多张图片并排版'
                : '上传原图并设置圆角',
            '导出成品',
          ]}
          onFiles={(files) =>
            toolTab === 'single'
              ? loadFile(files[0])
              : toolTab === 'icons'
                ? loadIconFile(files[0])
                : addCollageFiles(files)
          }
        >
          {(['single', 'collage', 'icons'] as const).map((id, i) => (
            <button key={id} aria-pressed={toolTab === id} onClick={() => setToolTab(id)}>
              {['快捷精修', '多图拼接', '图标生成'][i]}
            </button>
          ))}
        </StartPanel>
      ) : toolTab !== 'ps' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
          <div className="lg:col-span-4 bg-[#ffffff] border border-[#e2e3ec] rounded-xl p-4 space-y-4 flex flex-col shadow-[0_1px_3px_rgba(0,0,0,0.06)]">

        {toolTab === 'single' && (
          <>
            <div>
              <h3 className="text-xs font-semibold text-[#45485f] mb-2">旋转与翻转{imgEl && <span className="float-right font-normal tabular-nums">{outputSize}</span>}</h3>
              <div className="grid grid-cols-3 gap-2">
                <button
                  disabled={!imgEl}
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="py-2 rounded-lg bg-[#f8f8fc] hover:bg-[#eeedff] disabled:opacity-40 text-xs text-[#202132] border border-[#e2e3ec] flex items-center justify-center gap-1"
                >
                  <RotateCw className="w-3.5 h-3.5 text-[#5952ce]" />
                  旋转90°
                </button>
                <button
                  disabled={!imgEl}
                  onClick={() => setFlipH((v) => !v)}
                  className="py-2 rounded-lg bg-[#f8f8fc] hover:bg-[#eeedff] disabled:opacity-40 text-xs text-[#202132] border border-[#e2e3ec] flex items-center justify-center gap-1"
                >
                  <FlipHorizontal className="w-3.5 h-3.5 text-[#5952ce]" />
                  水平
                </button>
                <button
                  disabled={!imgEl}
                  onClick={() => setFlipV((v) => !v)}
                  className="py-2 rounded-lg bg-[#f8f8fc] hover:bg-[#eeedff] disabled:opacity-40 text-xs text-[#202132] border border-[#e2e3ec] flex items-center justify-center gap-1"
                >
                  <FlipVertical className="w-3.5 h-3.5 text-[#5952ce]" />
                  垂直
                </button>
              </div>
            </div>

            <div className="border-t border-[#e2e3ec] pt-3 space-y-2.5">
              <h3 className="text-xs font-semibold text-[#45485f] flex items-center gap-1.5">
                <Crop className="w-3.5 h-3.5 text-[#5952ce]" />
                比例裁剪 & 圆角
              </h3>
              <div className="grid grid-cols-5 gap-1">
                {CROP_RATIOS.map((r) => (
                  <button
                    key={r.id}
                    disabled={!imgEl}
                    onClick={() => setCropRatio(r.id)}
                    className={`py-1 rounded-md text-[11px] border transition disabled:opacity-40 ${
                      cropRatio === r.id
                        ? 'border-[#8b86f7] bg-[#635bdf] text-white font-medium'
                        : 'border-[#e2e3ec] bg-[#f8f8fc] text-[#45485f] hover:bg-[#eeedff]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-[#45485f] mb-1">
                  <span>圆角裁切</span>
                  <span>{cornerRadiusPct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  value={cornerRadiusPct}
                  disabled={!imgEl}
                  onChange={(e) => setCornerRadiusPct(Number(e.target.value))}
                  className="w-full accent-[#6a64ec]"
                />
              </div>
            </div>

            <div className="border-t border-[#e2e3ec] pt-3 space-y-2">
              <h3 className="text-xs font-semibold text-[#45485f] flex items-center gap-1.5">
                <Stamp className="w-3.5 h-3.5 text-[#5952ce]" />
                平铺水印
              </h3>
              <input
                type="text"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                placeholder="输入水印文字..."
                className="w-full px-3 py-1.5 rounded-lg bg-[#f8f8fc] border border-[#e2e3ec] text-xs text-[#202132] outline-none focus:border-[#8b86f7]"
              />
              <div>
                <div className="flex justify-between text-[11px] text-[#45485f] mb-1">
                  <span>透明度</span>
                  <span>{Math.round(watermarkOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={watermarkOpacity}
                  onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                  className="w-full accent-[#6a64ec]"
                />
              </div>
            </div>

            {palette.length > 0 && (
              <div className="border-t border-[#e2e3ec] pt-3 space-y-2">
                <h3 className="text-xs font-semibold text-[#45485f] flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[#5952ce]" />
                  主色调提取（点击复制 HEX）
                </h3>
                <div className="flex items-center gap-1.5">
                  {palette.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => {
                        void navigator.clipboard?.writeText(hex);
                        setCopiedHex(hex);
                        setTimeout(() => setCopiedHex(null), 1500);
                      }}
                      title={hex}
                      className="flex-1 h-8 rounded-lg border border-[#e2e3ec] flex items-center justify-center text-[10px] font-mono transition hover:scale-105"
                      style={{ backgroundColor: hex }}
                    >
                      {copiedHex === hex && (
                        <Check className="w-3.5 h-3.5 text-white drop-shadow" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-[#e2e3ec] pt-3">
              <button
                disabled={!imgEl}
                onClick={() => setMosaicMode((m) => !m)}
                className={`w-full py-2 rounded-xl border text-xs font-medium transition ${
                  mosaicMode
                    ? 'bg-[#635bdf] border-[#8b86f7] text-white'
                    : 'bg-[#f8f8fc] border-[#e2e3ec] text-[#45485f] hover:bg-[#eeedff]'
                }`}
              >
                {mosaicMode ? '马赛克画笔已开启 (在图上涂抹)' : '开启马赛克画笔'}
              </button>
              {!!strokes.length && <div className="flex gap-2 mt-2">
                <button className="studio-option" onClick={()=>setStrokes(s=>s.slice(0,-1))}>撤销一笔</button>
                <button className="studio-option" onClick={()=>setStrokes([])}>清空马赛克</button>
              </div>}
            </div>
          </>
        )}

        {toolTab === 'collage' && (
          <div className="space-y-4">
            <label className="cursor-pointer w-full py-2.5 px-3 rounded-xl bg-[#f8f8fc] hover:bg-[#eeedff] border border-[#e2e3ec] text-xs font-medium text-[#202132] flex items-center justify-center gap-1.5 transition">
              <Upload className="w-3.5 h-3.5 text-[#5952ce]" />
              添加拼图图片（可多选）
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) addCollageFiles(e.target.files);
                }}
              />
            </label>

            <div>
              <h3 className="text-xs font-semibold text-[#45485f] mb-2 flex items-center gap-1.5">
                <Grid2x2 className="w-3.5 h-3.5 text-[#5952ce]" />
                拼接布局
              </h3>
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
                    onClick={() => setCollageLayout(l.id)}
                    className={`py-1.5 rounded-lg text-xs border transition ${
                      collageLayout === l.id
                        ? 'border-[#8b86f7] bg-[#635bdf] text-white font-medium'
                        : 'border-[#e2e3ec] bg-[#f8f8fc] text-[#45485f] hover:bg-[#eeedff]'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-[#45485f] mb-1">
                <span>图片间距</span>
                <span>{collageGap} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                value={collageGap}
                onChange={(e) => setCollageGap(Number(e.target.value))}
                className="w-full accent-[#6a64ec]"
              />
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[#45485f] mb-1.5">拼图底色</h3>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: '纯白', hex: '#ffffff' },
                  { label: '暖纸', hex: '#f3f0ec' },
                  { label: '深黑', hex: '#141210' },
                  { label: '透明', hex: 'transparent' },
                ].map((bg) => (
                  <button
                    key={bg.hex}
                    onClick={() => setCollageBg(bg.hex)}
                    className={`py-1 rounded-md text-[11px] border ${
                      collageBg === bg.hex
                        ? 'border-[#8b86f7] bg-[#f8f8fc] font-medium text-[#202132]'
                        : 'border-[#e2e3ec] bg-[#f8f8fc]/60 text-[#45485f]'
                    }`}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>
            </div>

            {collageImgs.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto border-t border-[#e2e3ec] pt-3">
                {collageImgs.map((it, idx) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-[#f8f8fc] border border-[#e2e3ec] text-xs"
                  >
                    <span className="truncate text-[#202132]">
                      {idx + 1}. {it.name}
                    </span>
                    <button disabled={!idx} aria-label="向前移动" className="ml-auto mr-2 p-1 rounded hover:bg-[#eeedff] text-[#676b82] hover:text-[#5952ce] disabled:opacity-30"
                      onClick={() => setCollageImgs(images => {
                        const next = [...images];
                        [next[idx-1], next[idx]] = [next[idx], next[idx-1]];
                        return next;
                      })}><ArrowUp className="w-3.5 h-3.5" /></button>
                    <button
                      onClick={() => {
                        URL.revokeObjectURL(it.url);
                        setCollageImgs((prev) => prev.filter((p) => p.id !== it.id));
                      }}
                      className="text-[#676b82] hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {toolTab === 'icons' && (
          <div className="space-y-4">
            <p className="text-xs text-[#45485f] leading-relaxed">
              上传一张正方形 Logo 或图标，一键打包网站与 App 所需的{' '}
              <span className="font-mono text-[#5952ce]">favicon.ico</span>（16/32/48）及多尺寸 PNG（16~512px）。
            </p>
            <label className="cursor-pointer w-full py-2.5 px-3 rounded-xl bg-[#f8f8fc] hover:bg-[#eeedff] border border-[#e2e3ec] text-xs font-medium text-[#202132] flex items-center justify-center gap-1.5 transition">
              <Upload className="w-3.5 h-3.5 text-[#5952ce]" />
              {iconImg ? '更换图标源图' : '上传图标源图'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) loadIconFile(file);
                }}
              />
            </label>
            <div>
              <div className="flex justify-between text-[11px] text-[#45485f] mb-1">
                <span>图标圆角</span>
                <span>{iconRadiusPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={50}
                value={iconRadiusPct}
                onChange={(e) => setIconRadiusPct(Number(e.target.value))}
                className="w-full accent-[#6a64ec]"
              />
            </div>
            <button
              disabled={!iconImg || iconBuilding}
              onClick={() => void handleExportIconBundle()}
              className="btn-tactile-dark w-full py-2.5 px-4 rounded-xl disabled:opacity-40 text-sm font-medium flex items-center justify-center gap-2"
            >
              <Archive className="w-4 h-4" />
              {iconBuilding ? '正在打包...' : '导出图标包 ZIP'}
            </button>
          </div>
        )}

        {toolTab !== 'icons' && (
          <>
            <div className="grid grid-cols-2 gap-2 mt-auto">
              {onApplyToCanvas && (
                <>
                  <button
                    type="button"
                    disabled={toolTab === 'single' ? !imgEl : !collageImgs.length}
                    onClick={() => handleApplyToCanvas('new')}
                    className="btn-tactile-primary col-span-2 py-2.5 px-3 rounded-xl text-xs font-semibold disabled:opacity-40"
                  >
                    放回画布（新图）
                  </button>
                  {canReplaceCanvasNode && toolTab === 'single' && (
                    <button
                      type="button"
                      disabled={!imgEl}
                      onClick={() => handleApplyToCanvas('replace')}
                      className="studio-option col-span-2 disabled:opacity-40 font-medium text-[#5952ce]"
                    >
                      替换画布原图
                    </button>
                  )}
                </>
              )}
              {!modalMode && (
                <button
                  type="button"
                  disabled={toolTab === 'single' ? !imgEl : !collageImgs.length}
                  onClick={() => handleSendTo('ps', 'replace')}
                  className="studio-option col-span-2 disabled:opacity-40 flex items-center justify-center gap-1.5 font-medium text-[#5952ce] hover:bg-[#eeedff]"
                >
                  <Layers className="w-3.5 h-3.5" />
                  发送到 PS 精修
                </button>
              )}
              <button
                className="studio-option col-span-2 disabled:opacity-40"
                disabled={toolTab === 'single' ? !imgEl : !collageImgs.length}
                onClick={() => void handleSendTo('restore')}
              >
                高清修复
              </button>
              {onSendToMockup && (
                <button
                  disabled={toolTab === 'single' ? !imgEl : collageImgs.length === 0}
                  onClick={() => handleSendTo('mockup')}
                  className="py-2 px-2.5 rounded-xl border border-[#e2e3ec] bg-[#f8f8fc] hover:bg-[#eeedff] disabled:opacity-40 text-xs font-medium text-[#5952ce] flex items-center justify-center gap-1 transition"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  发到样机
                </button>
              )}
              {onSendToCompress && (
                <button
                  disabled={toolTab === 'single' ? !imgEl : collageImgs.length === 0}
                  onClick={() => handleSendTo('compress')}
                  className="py-2 px-2.5 rounded-xl border border-[#e2e3ec] bg-[#f8f8fc] hover:bg-[#eeedff] disabled:opacity-40 text-xs font-medium text-[#5952ce] flex items-center justify-center gap-1 transition"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  去压缩
                </button>
              )}
            </div>

            <button
              disabled={toolTab === 'single' ? !imgEl : collageImgs.length === 0}
              onClick={handleDownload}
              className="btn-tactile-dark w-full py-2.5 px-4 rounded-xl disabled:opacity-40 text-sm font-medium flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              导出图片
            </button>
          </>
        )}
      </div>

      {/* Right Preview Area */}
      <div className="order-first lg:col-span-8 bg-[#ffffff] border border-[#e2e3ec] rounded-xl p-4 flex items-center justify-center bg-checkerboard min-h-[460px] shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        {toolTab === 'single' && (
          <>
            {!imgEl ? (
              <label className="cursor-pointer flex flex-col items-center justify-center p-10 border border-dashed border-[#e2e3ec] hover:border-[#8b86f7] rounded-xl bg-[#ffffff]/90 transition">
                <Upload className="w-9 h-9 text-[#5952ce] mb-3" />
                <p className="text-sm text-[#202132] font-medium">
                  点击上传图片进行裁剪、圆角、水印、取色或打码
                </p>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) loadFile(file);
                  }}
                />
              </label>
            ) : (
              <div className="flex flex-col items-center gap-3 max-w-full">
                <canvas
                  ref={canvasRef}
                  onPointerDown={e => {
                    if (!mosaicMode) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    isPaintingMosaicRef.current = true;
                    paintMosaicAt(e, true);
                  }}
                  onPointerMove={(e) => {
                    if (isPaintingMosaicRef.current) paintMosaicAt(e);
                  }}
                  onPointerUp={() => {
                    isPaintingMosaicRef.current = false;
                  }}
                  onPointerCancel={() => {
                    isPaintingMosaicRef.current = false;
                  }}
                  className={`max-w-full max-h-[68vh] object-contain rounded-lg shadow-[0_8px_30px_rgba(24,22,20,0.12)] ${
                    mosaicMode ? 'cursor-crosshair touch-none' : 'cursor-default'
                  }`}
                />
                <label className="cursor-pointer text-xs text-[#5952ce] hover:underline">
                  更换图片
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) loadFile(file);
                    }}
                  />
                </label>
              </div>
            )}
          </>
        )}

        {toolTab === 'collage' && (
          <>
            {collageImgs.length === 0 ? (
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.length) addCollageFiles(e.dataTransfer.files);
                }}
                className="cursor-pointer flex flex-col items-center justify-center p-10 border border-dashed border-[#e2e3ec] hover:border-[#8b86f7] rounded-xl bg-[#ffffff]/90 transition"
              >
                <Upload className="w-9 h-9 text-[#5952ce] mb-3" />
                <p className="text-sm text-[#202132] font-medium">拖入或点击选择多张图片进行拼图</p>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) addCollageFiles(e.target.files);
                  }}
                />
              </label>
            ) : (
              <canvas
                ref={collageCanvasRef}
                className="max-w-full max-h-[70vh] object-contain rounded-lg shadow-[0_8px_30px_rgba(24,22,20,0.12)]"
              />
            )}
          </>
        )}

        {toolTab === 'icons' && (
          <>
            {!iconImg ? (
              <label className="cursor-pointer flex flex-col items-center justify-center p-10 border border-dashed border-[#e2e3ec] hover:border-[#8b86f7] rounded-xl bg-[#ffffff]/90 transition">
                <Upload className="w-9 h-9 text-[#5952ce] mb-3" />
                <p className="text-sm text-[#202132] font-medium">
                  上传图标或 Logo，预览多尺寸并导出 ICO + PNG 包
                </p>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) loadIconFile(file);
                  }}
                />
              </label>
            ) : (
              <div className="flex flex-wrap items-end justify-center gap-6 p-6 bg-[#ffffff]/90 rounded-xl border border-[#e2e3ec]">
                {[128, 64, 32, 16].map((sz) => (
                  <div key={sz} className="flex flex-col items-center gap-2">
                    <div
                      style={{
                        width: sz,
                        height: sz,
                        borderRadius: `${iconRadiusPct}%`,
                      }}
                      className="overflow-hidden shadow border border-[#e2e3ec] bg-white"
                    >
                      <img
                        src={iconUrl ?? ''}
                        alt={`${sz}px`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="text-[11px] font-mono text-[#45485f]">
                      {sz}×{sz}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
      ) : null}
    </div>
  );
};
