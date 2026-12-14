import React, { useEffect, useRef, useState } from 'react';
import { Download, FlipHorizontal, FlipVertical, RotateCw, Stamp, Upload } from 'lucide-react';

export const QuickToolkit: React.FC = () => {
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [flipH, setFlipH] = useState<boolean>(false);
  const [flipV, setFlipV] = useState<boolean>(false);
  const [watermarkText, setWatermarkText] = useState<string>('');
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(0.35);
  const [mosaicMode, setMosaicMode] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isPaintingMosaicRef = useRef<boolean>(false);
  const mosaicMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadFile = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImgEl(img);
      setRotation(0);
      setFlipH(false);
      setFlipV(false);
      mosaicMaskCanvasRef.current = null;
    };
    img.src = url;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgEl) return;

    const isSwapped = rotation % 180 !== 0;
    const w = isSwapped ? imgEl.height : imgEl.width;
    const h = isSwapped ? imgEl.width : imgEl.height;

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(imgEl, -imgEl.width / 2, -imgEl.height / 2);
    ctx.restore();

    // Composite mosaic strokes if any
    if (mosaicMaskCanvasRef.current) {
      ctx.drawImage(mosaicMaskCanvasRef.current, 0, 0, w, h);
    }

    // Draw tiled watermark
    if (watermarkText.trim()) {
      ctx.save();
      ctx.globalAlpha = watermarkOpacity;
      ctx.fillStyle = '#ffffff';
      const fontSize = Math.max(20, Math.round(w / 24));
      ctx.font = `600 ${fontSize}px Inter, sans-serif`;
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-Math.PI / 6);
      const stepX = fontSize * (watermarkText.length + 3);
      const stepY = fontSize * 4;
      for (let y = -h; y <= h; y += stepY) {
        for (let x = -w; x <= w; x += stepX) {
          ctx.fillText(watermarkText, x, y);
        }
      }
      ctx.restore();
    }
  }, [imgEl, rotation, flipH, flipV, watermarkText, watermarkOpacity]);

  const applyMosaicAt = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !mosaicMode) return;
    if (!mosaicMaskCanvasRef.current) {
      const m = document.createElement('canvas');
      m.width = canvas.width;
      m.height = canvas.height;
      mosaicMaskCanvasRef.current = m;
    }

    const rect = canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * canvas.height);

    const ctx = canvas.getContext('2d')!;
    const mCtx = mosaicMaskCanvasRef.current.getContext('2d')!;
    const blockSize = Math.max(12, Math.round(canvas.width / 60));
    const brushRadius = blockSize * 2.5;

    for (let by = y - brushRadius; by <= y + brushRadius; by += blockSize) {
      for (let bx = x - brushRadius; bx <= x + brushRadius; bx += blockSize) {
        if (bx < 0 || by < 0 || bx >= canvas.width || by >= canvas.height) continue;
        if (Math.hypot(bx - x, by - y) > brushRadius) continue;
        const px = ctx.getImageData(bx, by, 1, 1).data;
        const color = `rgb(${px[0]}, ${px[1]}, ${px[2]})`;
        mCtx.fillStyle = color;
        mCtx.fillRect(bx, by, blockSize, blockSize);
        ctx.fillStyle = color;
        ctx.fillRect(bx, by, blockSize, blockSize);
      }
    }
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `edited-${Date.now()}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      <div className="lg:col-span-4 bg-neutral-900/80 border border-neutral-800 rounded-2xl p-5 flex flex-col gap-5">
        <div>
          <h2 className="text-base font-semibold text-white">旋转 / 翻转 / 水印 / 隐私打码</h2>
          <p className="text-xs text-neutral-400 mt-1">纯本地 Canvas 2D 实时编辑导出</p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            disabled={!imgEl}
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="py-2 px-3 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-neutral-700 text-xs flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <RotateCw className="w-3.5 h-3.5" /> 旋转90°
          </button>
          <button
            disabled={!imgEl}
            onClick={() => setFlipH((v) => !v)}
            className="py-2 px-3 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-neutral-700 text-xs flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <FlipHorizontal className="w-3.5 h-3.5" /> 水平翻转
          </button>
          <button
            disabled={!imgEl}
            onClick={() => setFlipV((v) => !v)}
            className="py-2 px-3 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-neutral-700 text-xs flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <FlipVertical className="w-3.5 h-3.5" /> 垂直翻转
          </button>
        </div>

        <div className="border-t border-neutral-800 pt-4 space-y-3">
          <label className="text-xs font-medium text-neutral-300 flex items-center gap-1.5">
            <Stamp className="w-3.5 h-3.5 text-indigo-400" />
            平铺文字水印
          </label>
          <input
            type="text"
            placeholder="输入水印文字，如：仅限内部使用"
            value={watermarkText}
            onChange={(e) => setWatermarkText(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-white focus:outline-none focus:border-indigo-500"
          />
          <div>
            <div className="flex justify-between text-xs text-neutral-400 mb-1">
              <span>水印透明度</span>
              <span>{Math.round(watermarkOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.9}
              step={0.05}
              value={watermarkOpacity}
              onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>
        </div>

        <div className="border-t border-neutral-800 pt-4">
          <button
            disabled={!imgEl}
            onClick={() => setMosaicMode((m) => !m)}
            className={`w-full py-2.5 rounded-xl border text-xs font-medium transition ${
              mosaicMode
                ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                : 'bg-neutral-950 border-neutral-800 text-neutral-300'
            }`}
          >
            {mosaicMode ? '马赛克画笔已开启 (在图上涂抹)' : '开启隐私马赛克画笔'}
          </button>
        </div>

        <button
          disabled={!imgEl}
          onClick={handleDownload}
          className="mt-auto w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-sm font-medium text-white flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4" />
          导出编辑后图片
        </button>
      </div>

      <div className="lg:col-span-8 bg-neutral-900/60 border border-neutral-800 rounded-2xl p-4 flex items-center justify-center bg-checkerboard min-h-[460px]">
        {!imgEl ? (
          <label className="cursor-pointer flex flex-col items-center justify-center p-10 border-2 border-dashed border-neutral-700 hover:border-indigo-500 rounded-2xl bg-neutral-950/70">
            <Upload className="w-10 h-10 text-indigo-400 mb-3" />
            <p className="text-sm text-neutral-200">点击上传图片进行旋转、水印或打码</p>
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
          <canvas
            ref={canvasRef}
            onMouseDown={(e) => {
              isPaintingMosaicRef.current = true;
              applyMosaicAt(e);
            }}
            onMouseMove={(e) => {
              if (isPaintingMosaicRef.current) applyMosaicAt(e);
            }}
            onMouseUp={() => {
              isPaintingMosaicRef.current = false;
            }}
            onMouseLeave={() => {
              isPaintingMosaicRef.current = false;
            }}
            className={`max-w-full max-h-[68vh] object-contain rounded-lg shadow-2xl ${
              mosaicMode ? 'cursor-crosshair' : ''
            }`}
          />
        )}
      </div>
    </div>
  );
};
