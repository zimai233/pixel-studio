import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileDown,
  FlipHorizontal,
  FlipVertical,
  RotateCw,
  Smartphone,
  Stamp,
  Upload,
} from 'lucide-react';

export interface QuickToolkitProps {
  onSendToMockup?: (file: File) => void;
  onSendToCompress?: (file: File) => void;
}

export const QuickToolkit: React.FC<QuickToolkitProps> = ({
  onSendToMockup,
  onSendToCompress,
}) => {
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

    if (mosaicMaskCanvasRef.current) {
      ctx.drawImage(mosaicMaskCanvasRef.current, 0, 0, w, h);
    }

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

  const handleSendTo = (target: 'mockup' | 'compress') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `edited-${Date.now()}.png`, { type: 'image/png' });
      if (target === 'mockup') onSendToMockup?.(file);
      else onSendToCompress?.(file);
    }, 'image/png');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      <div className="lg:col-span-4 bg-[#efebe6] border border-[#e2dacf] rounded-2xl p-5 flex flex-col gap-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <div>
          <h2 className="text-base font-semibold text-[#181614]">旋转 / 翻转 / 水印 / 打码</h2>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            disabled={!imgEl}
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="py-2 px-3 rounded-xl bg-[#f3f0ec] border border-[#e2dacf] hover:bg-[#e9e3db] text-xs text-[#181614] flex items-center justify-center gap-1.5 disabled:opacity-40 transition"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#645034]" /> 旋转90°
          </button>
          <button
            disabled={!imgEl}
            onClick={() => setFlipH((v) => !v)}
            className="py-2 px-3 rounded-xl bg-[#f3f0ec] border border-[#e2dacf] hover:bg-[#e9e3db] text-xs text-[#181614] flex items-center justify-center gap-1.5 disabled:opacity-40 transition"
          >
            <FlipHorizontal className="w-3.5 h-3.5 text-[#645034]" /> 水平翻转
          </button>
          <button
            disabled={!imgEl}
            onClick={() => setFlipV((v) => !v)}
            className="py-2 px-3 rounded-xl bg-[#f3f0ec] border border-[#e2dacf] hover:bg-[#e9e3db] text-xs text-[#181614] flex items-center justify-center gap-1.5 disabled:opacity-40 transition"
          >
            <FlipVertical className="w-3.5 h-3.5 text-[#645034]" /> 垂直翻转
          </button>
        </div>

        <div className="border-t border-[#e2dacf] pt-4 space-y-3">
          <label className="text-xs font-medium text-[#545454] flex items-center gap-1.5">
            <Stamp className="w-3.5 h-3.5 text-[#645034]" />
            平铺文字水印
          </label>
          <input
            type="text"
            placeholder="输入水印文字"
            value={watermarkText}
            onChange={(e) => setWatermarkText(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[#f3f0ec] border border-[#e2dacf] text-xs text-[#181614] placeholder:text-[#92897d] focus:outline-none focus:border-[#645034]"
          />
          <div>
            <div className="flex justify-between text-xs text-[#545454] mb-1">
              <span>水印透明度</span>
              <span className="font-mono text-[#645034]">{Math.round(watermarkOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.9}
              step={0.05}
              value={watermarkOpacity}
              onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
              className="w-full accent-[#645034]"
            />
          </div>
        </div>

        <div className="border-t border-[#e2dacf] pt-4">
          <button
            disabled={!imgEl}
            onClick={() => setMosaicMode((m) => !m)}
            className={`w-full py-2.5 rounded-xl border text-xs font-medium transition ${
              mosaicMode
                ? 'bg-[#fa5414] border-[#c12d0b] text-white'
                : 'bg-[#f3f0ec] border-[#e2dacf] text-[#545454] hover:bg-[#e9e3db]'
            }`}
          >
            {mosaicMode ? '马赛克画笔已开启 (在图上涂抹)' : '开启隐私马赛克画笔'}
          </button>
        </div>

        {(onSendToMockup || onSendToCompress) && (
          <div className="grid grid-cols-2 gap-2 mt-auto">
            {onSendToMockup && (
              <button
                disabled={!imgEl}
                onClick={() => handleSendTo('mockup')}
                className="py-2 px-2.5 rounded-xl border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] disabled:opacity-40 text-xs font-medium text-[#645034] flex items-center justify-center gap-1 transition"
              >
                <Smartphone className="w-3.5 h-3.5" />
                发到样机
              </button>
            )}
            {onSendToCompress && (
              <button
                disabled={!imgEl}
                onClick={() => handleSendTo('compress')}
                className="py-2 px-2.5 rounded-xl border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] disabled:opacity-40 text-xs font-medium text-[#645034] flex items-center justify-center gap-1 transition"
              >
                <FileDown className="w-3.5 h-3.5" />
                去压缩
              </button>
            )}
          </div>
        )}

        <button
          disabled={!imgEl}
          onClick={handleDownload}
          className={`btn-tactile-dark w-full py-2.5 px-4 rounded-xl disabled:opacity-40 text-sm font-medium flex items-center justify-center gap-2 ${
            onSendToMockup || onSendToCompress ? '' : 'mt-auto'
          }`}
        >
          <Download className="w-4 h-4" />
          导出图片
        </button>
      </div>

      <div className="lg:col-span-8 bg-[#efebe6] border border-[#e2dacf] rounded-2xl p-4 flex items-center justify-center bg-checkerboard min-h-[460px] shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        {!imgEl ? (
          <label className="cursor-pointer flex flex-col items-center justify-center p-10 border border-dashed border-[#c9bfb2] hover:border-[#645034] rounded-xl bg-[#efebe6]/90 transition">
            <Upload className="w-9 h-9 text-[#645034] mb-3" />
            <p className="text-sm text-[#181614] font-medium">点击上传图片进行旋转、水印或打码</p>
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
            className={`max-w-full max-h-[68vh] object-contain rounded-lg shadow-[0_8px_30px_rgba(24,22,20,0.12)] border border-[#e2dacf] ${
              mosaicMode ? 'cursor-crosshair' : ''
            }`}
          />
        )}
      </div>
    </div>
  );
};
