import React, { useState } from 'react';
import JSZip from 'jszip';
import { Archive, Download, FileImage, Play, Trash2, Upload } from 'lucide-react';
import { codecClient } from '../services/codecClient';
import type { CompressFormat, CompressTaskItem } from '../types/studio';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function decodeFileToRGBA(
  file: File,
  maxWidth: number
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法解码图片'));
      el.src = url;
    });

    const scale = maxWidth > 0 && img.width > maxWidth ? maxWidth / img.width : 1;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    return { rgba: new Uint8ClampedArray(data), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const CompressAndConvert: React.FC = () => {
  const [items, setItems] = useState<CompressTaskItem[]>([]);
  const [targetFormat, setTargetFormat] = useState<CompressFormat>('webp');
  const [quality, setQuality] = useState<number>(80);
  const [maxWidth, setMaxWidth] = useState<number>(0); // 0 = keep original
  const [isRunning, setIsRunning] = useState<boolean>(false);

  const addFiles = (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    const next: CompressTaskItem[] = list.map((file) => ({
      id: crypto.randomUUID(),
      file,
      originalUrl: URL.createObjectURL(file),
      originalSize: file.size,
      width: 0,
      height: 0,
      status: 'pending',
    }));
    setItems((prev) => [...prev, ...next]);
  };

  const processAll = async () => {
    if (items.length === 0 || isRunning) return;
    setIsRunning(true);

    for (const item of items) {
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, status: 'processing', error: undefined } : it))
      );
      try {
        const { rgba, width, height } = await decodeFileToRGBA(item.file, maxWidth);
        const blob = await codecClient.encodeImage(rgba, width, height, targetFormat, quality);
        const compressedUrl = URL.createObjectURL(blob);

        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  width,
                  height,
                  compressedBlob: blob,
                  compressedUrl,
                  compressedSize: blob.size,
                  status: 'done',
                }
              : it
          )
        );
      } catch (err) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  status: 'error',
                  error: err instanceof Error ? err.message : '编码失败',
                }
              : it
          )
        );
      }
    }
    setIsRunning(false);
  };

  const downloadZip = async () => {
    const doneItems = items.filter((it) => it.status === 'done' && it.compressedBlob);
    if (doneItems.length === 0) return;

    const zip = new JSZip();
    const ext = targetFormat === 'jpeg' ? 'jpg' : targetFormat;
    for (const it of doneItems) {
      const baseName = it.file.name.replace(/\.[^.]+$/, '');
      zip.file(`${baseName}.${ext}`, it.compressedBlob!);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pixel-studio-batch-${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalOrig = items.reduce((s, it) => s + it.originalSize, 0);
  const totalOut = items.reduce((s, it) => s + (it.compressedSize ?? it.originalSize), 0);
  const savedPct = totalOrig > 0 ? Math.round(((totalOrig - totalOut) / totalOrig) * 100) : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      {/* Left Settings */}
      <div className="lg:col-span-4 bg-neutral-900/80 border border-neutral-800 rounded-2xl p-5 flex flex-col gap-5">
        <div>
          <h2 className="text-base font-semibold text-white">Squoosh WASM 批量压缩 & 转格式</h2>
          <p className="text-xs text-neutral-400 mt-1">
            使用 MozJPEG / libwebp / OxiPNG / AVIF WebAssembly 引擎本地极限压缩，不上传任何图片
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-300 mb-2">目标输出格式</label>
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                { id: 'webp', label: 'WebP' },
                { id: 'jpeg', label: 'JPG' },
                { id: 'png', label: 'PNG' },
                { id: 'avif', label: 'AVIF' },
              ] as const
            ).map((fmt) => (
              <button
                key={fmt.id}
                onClick={() => setTargetFormat(fmt.id)}
                className={`py-2 rounded-xl border text-xs font-semibold transition ${
                  targetFormat === fmt.id
                    ? 'bg-indigo-600 border-indigo-500 text-white'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs text-neutral-300 mb-1">
            <span>{targetFormat === 'png' ? 'OxiPNG 压缩等级映射' : '画质 (Quality)'}</span>
            <span className="text-indigo-400 font-mono">{quality}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={quality}
            onChange={(e) => setQuality(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-300 mb-1.5">
            限制最大宽度（px，0 表示保持原尺寸）
          </label>
          <div className="flex gap-2">
            {[0, 1920, 1280, 800].map((w) => (
              <button
                key={w}
                onClick={() => setMaxWidth(w)}
                className={`flex-1 py-1.5 rounded-lg text-xs border ${
                  maxWidth === w
                    ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400'
                }`}
              >
                {w === 0 ? '原图' : `${w}px`}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-auto space-y-2 pt-3 border-t border-neutral-800">
          <button
            onClick={processAll}
            disabled={items.length === 0 || isRunning}
            className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-sm font-medium text-white flex items-center justify-center gap-2 transition"
          >
            <Play className="w-4 h-4" />
            {isRunning ? '正在 WASM 压缩中...' : `开始处理 (${items.length} 张)`}
          </button>

          <button
            onClick={downloadZip}
            disabled={!items.some((i) => i.status === 'done')}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-sm font-medium text-white flex items-center justify-center gap-2 transition"
          >
            <Archive className="w-4 h-4" />
            打包下载 ZIP
          </button>
        </div>
      </div>

      {/* Right Queue List */}
      <div
        className="lg:col-span-8 bg-neutral-900/60 border border-neutral-800 rounded-2xl p-5 flex flex-col"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-medium text-white flex items-center gap-2 transition">
              <Upload className="w-4 h-4" />
              添加图片 (支持多选/拖拽)
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) addFiles(e.target.files);
                }}
              />
            </label>
            {items.length > 0 && (
              <button
                onClick={() => setItems([])}
                className="px-3 py-2 rounded-xl border border-neutral-800 text-xs text-neutral-400 hover:text-rose-400 flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> 清空
              </button>
            )}
          </div>

          {items.some((i) => i.status === 'done') && (
            <div className="text-xs text-neutral-300">
              总计: {formatBytes(totalOrig)} →{' '}
              <span className="text-emerald-400 font-semibold">{formatBytes(totalOut)}</span>{' '}
              <span className="ml-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                {savedPct >= 0 ? `省 ${savedPct}%` : `+${Math.abs(savedPct)}%`}
              </span>
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 text-center text-neutral-500">
            <FileImage className="w-12 h-12 mb-3 text-neutral-600" />
            <p className="text-sm text-neutral-300">把 PNG / JPG / WebP / SVG 图片拖到这里</p>
            <p className="text-xs mt-1">支持批量无损/有损压缩与互转</p>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5 overflow-y-auto max-h-[62vh] pr-1">
            {items.map((item) => {
              const ext = targetFormat === 'jpeg' ? 'jpg' : targetFormat;
              const outName = `${item.file.name.replace(/\.[^.]+$/, '')}.${ext}`;
              const pct =
                item.compressedSize !== undefined
                  ? Math.round(((item.originalSize - item.compressedSize) / item.originalSize) * 100)
                  : null;

              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-950/70 border border-neutral-800"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={item.compressedUrl ?? item.originalUrl}
                      alt={item.file.name}
                      className="w-12 h-12 rounded-lg object-cover bg-neutral-800 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-neutral-200 truncate">{item.file.name}</p>
                      <p className="text-xs text-neutral-400">
                        {formatBytes(item.originalSize)}
                        {item.compressedSize !== undefined && (
                          <>
                            {' → '}
                            <span className="text-emerald-400 font-medium">
                              {formatBytes(item.compressedSize)}
                            </span>
                            {pct !== null && (
                              <span className="ml-1.5 text-[11px] text-emerald-300">
                                ({pct >= 0 ? `-${pct}%` : `+${Math.abs(pct)}%`})
                              </span>
                            )}
                          </>
                        )}
                      </p>
                      {item.error && <p className="text-xs text-rose-400">{item.error}</p>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === 'processing' && (
                      <span className="text-xs text-indigo-400 animate-pulse">处理中...</span>
                    )}
                    {item.status === 'done' && item.compressedUrl && (
                      <a
                        href={item.compressedUrl}
                        download={outName}
                        className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-white flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        下载
                      </a>
                    )}
                    <button
                      onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      className="p-1.5 text-neutral-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
