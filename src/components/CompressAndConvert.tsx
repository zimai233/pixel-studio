import { StartPanel } from './StartPanel';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImageCompare } from './ImageCompare';
import JSZip from 'jszip';
import { Archive, Download, FileImage, Play, Trash2, Upload } from 'lucide-react';
import { codecClient } from '../services/codecClient';
import type { CompressFormat, CompressTaskItem } from '../types/studio';
import type { CanvasApplyPayload } from '../types/canvas';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function decodeFileToRGBA(
  file: File,
  maxWidth: number, flatten: boolean
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number; sourceWidth: number; sourceHeight: number }> {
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
    if (flatten) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    return { rgba: data, width, height, sourceWidth: img.width, sourceHeight: img.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface CompressAndConvertProps {
  externalFile?: { file: File; token: number } | null;
  externalFiles?: { files: File[]; token: number } | null;
  onApplyToCanvas?: (payload: CanvasApplyPayload) => void;
}

export const CompressAndConvert: React.FC<CompressAndConvertProps> = ({
  externalFile,
  externalFiles,
  onApplyToCanvas,
}) => {
  const [items, setItems] = useState<CompressTaskItem[]>([]);
  const [targetFormat, setTargetFormat] = useState<CompressFormat>('webp');
  const [quality, setQuality] = useState<number>(80);
  const [maxWidth, setMaxWidth] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);

  const [selected, setSelected] = useState('');
  const [previewBusy, setPreviewBusy] = useState(false);
  const active = items.find(it => it.id === selected) ?? items[0];
  const files = useRef<CompressTaskItem[]>([]);
  useEffect(() => {
    const retained = new Set(items.flatMap(it => [it.originalUrl, it.compressedUrl]));
    for (const it of files.current) {
      for (const url of [it.originalUrl, it.compressedUrl]) if (url && !retained.has(url)) URL.revokeObjectURL(url);
    }
    files.current = items;
  }, [items]);
  useEffect(() => () => {
    for (const it of files.current) {
      URL.revokeObjectURL(it.originalUrl);
      if (it.compressedUrl) URL.revokeObjectURL(it.compressedUrl);
    }
  }, []);

  const clearOutputs = () => setItems(prev => prev.map(it => ({
    ...it, status: 'pending', compressedUrl: undefined, compressedSize: undefined,
    compressedBlob: undefined, error: undefined,
  })));

  const addFiles = useCallback((files: FileList | File[]) => {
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
    if (next[0]) setSelected(next[0].id);
    setItems((prev) => [...prev, ...next]);
  }, []);

  const token = useRef<number | null>(null);
  const batchToken = useRef<number | null>(null);
  useEffect(() => {
    if (externalFile?.file && token.current !== externalFile.token) {
      token.current = externalFile.token;
      addFiles([externalFile.file]);
    }
  }, [externalFile, addFiles]);

  useEffect(() => {
    if (externalFiles?.files?.length && batchToken.current !== externalFiles.token) {
      batchToken.current = externalFiles.token;
      addFiles(externalFiles.files);
    }
  }, [externalFiles, addFiles]);

  const encode = useCallback(async (item: CompressTaskItem, cancelled: () => boolean) => {
    let update: Partial<CompressTaskItem>;
    try {
      const { rgba, ...sizes } = await decodeFileToRGBA(item.file, maxWidth, targetFormat === 'jpeg');
      if (cancelled()) return;
      const blob = await codecClient.encodeImage(rgba, sizes.width, sizes.height, targetFormat, quality);
      if (cancelled()) return;
      update = { ...sizes, compressedBlob: blob, compressedUrl: URL.createObjectURL(blob),
        compressedSize: blob.size, status: 'done', error: undefined };
    } catch (err) {
      if (cancelled()) return;
      update = { status: 'error', error: err instanceof Error ? err.message : '编码失败' };
    }
    setItems(prev => prev.map(it => it.id === item.id ? { ...it, ...update } : it));
  }, [quality, maxWidth, targetFormat]);

  // Encode only the selected image until the user starts the full batch.
  useEffect(() => {
    if (!active || active.status !== 'pending' || isRunning) {
      setPreviewBusy(false);
      return;
    }
    let cancelled = false;
    setPreviewBusy(true);
    const timer = window.setTimeout(() => {
      void encode(active, () => cancelled).finally(() => { if (!cancelled) setPreviewBusy(false); });
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [active, encode, isRunning]);

  const processAll = async () => {
    if (!items.length || isRunning) return;
    setIsRunning(true);
    for (const item of items) {
      if (item.status === 'done') continue;
      setItems(prev => prev.map(it => it.id === item.id ? { ...it, status: 'processing' } : it));
      await encode(item, () => false);
    }
    setIsRunning(false);
  };

  const downloadZip = async () => {
    const doneItems = items.filter((it) => it.status === 'done' && it.compressedBlob);
    if (doneItems.length === 0) return;

    const zip = new JSZip();
    const ext = targetFormat === 'jpeg' ? 'jpg' : targetFormat;
    const used = new Set<string>();
    for (const it of doneItems) {
      const baseName = it.file.name.replace(/\.[^.]+$/, '');
      let name = baseName + '.' + ext;
      let n = 2;
      while (used.has(name)) name = baseName + '-' + n++ + '.' + ext;
      used.add(name);
      zip.file(name, it.compressedBlob!);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pixel-studio-batch-${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const completed = items.filter(it => it.status === "done");
  const totalOrig = completed.reduce((s, it) => s + it.originalSize, 0);
  const totalOut = completed.reduce((s, it) => s + (it.compressedSize ?? it.originalSize), 0);
  const savedPct = totalOrig > 0 ? Math.round(((totalOrig - totalOut) / totalOrig) * 100) : 0;

  if (!items.length) return <StartPanel title="压缩图片与转换格式" multiple steps={['添加图片','预览大小与画质','下载文件或 ZIP']} onFiles={addFiles}/>;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      <div className="lg:col-span-4 bg-[#ffffff] border border-[#e6e6e6] rounded-xl p-5 flex flex-col gap-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <div>
          <h2 className="text-base font-semibold text-[#1e1e1e]">批量压缩 & 转格式</h2>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#444444] mb-2">目标输出格式</label>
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
                disabled={isRunning} onClick={() => { if (targetFormat !== fmt.id) { clearOutputs(); setTargetFormat(fmt.id); } }}
                className={`py-2 rounded-xl border text-xs font-semibold transition ${
                  targetFormat === fmt.id
                    ? 'bg-[#0d99ff] border-[#0d99ff] text-white'
                    : 'bg-[#f5f5f5] border-[#e6e6e6] text-[#444444] hover:bg-[#e5f4ff]'
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs text-[#444444] mb-1">
            <span>{targetFormat === 'png' ? 'PNG 无损压缩 · 数值越低压缩越慢' : '压缩画质'}</span>
            <span className="text-[#007be5] font-mono">{quality}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={quality}
            disabled={isRunning} onChange={(e) => { clearOutputs(); setQuality(+e.target.value); }}
            className="w-full accent-[#0d99ff]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#444444] mb-1.5">
            限制最大宽度
          </label>
          <div className="flex gap-2">
            {[0, 1920, 1280, 800].map((w) => (
              <button
                key={w}
                disabled={isRunning} onClick={() => { if (maxWidth !== w) { clearOutputs(); setMaxWidth(w); } }}
                className={`flex-1 py-1.5 rounded-lg text-xs border transition ${
                  maxWidth === w
                    ? 'bg-[#f5f5f5] border-[#0d99ff] text-[#1e1e1e] font-medium'
                    : 'bg-[#f5f5f5]/60 border-[#e6e6e6] text-[#444444] hover:bg-[#e5f4ff]'
                }`}
              >
                {w === 0 ? '原图' : `${w}px`}
              </button>
            ))}
          </div>
        </div>

        <label className="text-xs text-[#444444] flex items-center gap-2">
          自定义宽度
          <input type="number" className="min-w-0 flex-1 bg-[#f5f5f5] border border-[#e6e6e6] rounded-lg px-3 py-2"
            min={1} max={16384} placeholder="原图宽度" value={maxWidth || ''} disabled={isRunning}
            onChange={e => {clearOutputs(); setMaxWidth(Math.max(0, Math.min(16384, Math.floor(+e.target.value))));}}/>
          px
        </label>
        {targetFormat === 'jpeg' && <p className="text-xs text-[#007be5]">JPG 不支持透明，透明区域将填充为白色。</p>}
        <div className="space-y-2.5 pt-3 border-t border-[#e6e6e6]">
          <button
            onClick={processAll}
            disabled={items.length === 0 || isRunning || items.every(it=>it.status==='done')}
            className="btn-tactile-primary w-full py-2.5 px-4 rounded-xl disabled:opacity-40 text-sm font-medium flex items-center justify-center gap-2"
          >
            <Play className="w-4 h-4" />
            {isRunning ? '处理中...' : items.length && items.every(it=>it.status==='done') ? '已完成全部压缩' : `开始处理 (${items.length} 张)`}
          </button>

          <button
            onClick={downloadZip}
            disabled={isRunning || !items.some((i) => i.status === 'done')}
            className="btn-tactile-dark w-full py-2.5 px-4 rounded-xl disabled:opacity-40 text-sm font-medium flex items-center justify-center gap-2"
          >
            <Archive className="w-4 h-4" />
            打包下载 ZIP
          </button>
        </div>
      </div>

      <div
        className="order-first lg:col-span-8 min-w-0 bg-[#ffffff] border border-[#e6e6e6] rounded-xl p-5 flex flex-col shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#e6e6e6]">
          <div className="flex items-center gap-3">
            <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-[#f5f5f5] hover:bg-[#e5f4ff] border border-[#e6e6e6] text-xs font-medium text-[#1e1e1e] flex items-center gap-2 transition">
              <Upload className="w-4 h-4 text-[#007be5]" />
              添加图片 (支持多选/拖拽)
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            {items.length > 0 && (
              <button
                disabled={isRunning} onClick={() => setItems([])}
                className="px-3 py-2 rounded-xl border border-[#e6e6e6] bg-[#f5f5f5] text-xs text-[#444444] hover:text-rose-700 flex items-center gap-1 transition"
              >
                <Trash2 className="w-3.5 h-3.5" /> 清空
              </button>
            )}
          </div>

          {items.some((i) => i.status === 'done') && (
            <div className="text-xs text-[#444444]">
              已处理 {completed.length}/{items.length} 张 · {formatBytes(totalOrig)} →{' '}
              <span className="text-emerald-700 font-semibold">{formatBytes(totalOut)}</span>{' '}
              <span className="ml-1 px-1.5 py-0.5 rounded bg-emerald-700/10 text-emerald-700">
                {savedPct >= 0 ? `省 ${savedPct}%` : `+${Math.abs(savedPct)}%`}
              </span>
            </div>
          )}
        </div>

        {active && <div className="mt-4 border-b border-[#e6e6e6] pb-4">
          <div className="flex flex-wrap justify-between gap-2 text-xs items-center mb-3">
            <strong className="text-sm">压缩预览 · {targetFormat.toUpperCase()}</strong>
            {active.status === 'done' && <div className="flex flex-wrap gap-x-3 tabular-nums">
              <span>原图 {active.sourceWidth} × {active.sourceHeight} px · {formatBytes(active.originalSize)}</span>
              <b className="text-[#007be5]">压缩后 {active.width} × {active.height} px · {formatBytes(active.compressedSize!)}</b>
            </div>}
            {previewBusy && <span aria-live="polite">正在生成实际压缩预览…</span>}
          </div>
          {active.compressedUrl && <ImageCompare original={active.originalUrl} result={active.compressedUrl}
            width={active.width} height={active.height} label="压缩后"/>}
        </div>}
        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 text-center text-[#6e6e6e]">
            <FileImage className="w-12 h-12 mb-3 text-[#007be5]" />
            <p className="text-sm text-[#444444]">把 PNG / JPG / WebP / SVG 图片拖到这里</p>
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
                  className={'flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#f5f5f5] border ' +
                    (item.id === active?.id ? 'border-[#7cc4fa] bg-[#e5f4ff]' : 'border-[#e6e6e6]')}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1 basis-40">
                    <img
                      src={item.compressedUrl ?? item.originalUrl}
                      alt={item.file.name}
                      className="w-12 h-12 rounded-lg object-cover bg-[#e5f4ff] border border-[#e6e6e6] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1e1e1e] truncate">{item.file.name}</p>
                      <p className="text-xs text-[#444444]">
                        {formatBytes(item.originalSize)}
                        {item.compressedSize !== undefined && (
                          <>
                            {' → '}
                            <span className="text-emerald-700 font-medium">
                              {formatBytes(item.compressedSize)}
                            </span>
                            {pct !== null && (
                              <span className="ml-1.5 text-[11px] text-emerald-700">
                                ({pct >= 0 ? `-${pct}%` : `+${Math.abs(pct)}%`})
                              </span>
                            )}
                          </>
                        )}
                      </p>
                      {item.error && <p className="text-xs text-rose-700">{item.error}</p>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button className="studio-option" aria-pressed={item.id === active?.id}
                      onClick={()=>setSelected(item.id)}>预览</button>
                    {item.status === 'processing' && (
                      <span className="text-xs text-[#007be5] animate-pulse">处理中...</span>
                    )}
                    {item.status === 'done' && item.compressedUrl && (
                      <>
                        {onApplyToCanvas && item.compressedBlob && (
                          <button
                            type="button"
                            onClick={() => {
                              const file = new File([item.compressedBlob!], outName, {
                                type: item.compressedBlob!.type || `image/${targetFormat}`,
                              });
                              onApplyToCanvas({
                                file,
                                mode: 'new',
                                tag: '压缩转换',
                                title: outName,
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#e5f4ff] hover:bg-[#d1ebff] text-xs font-medium text-[#007be5] transition"
                          >
                            放回画布
                          </button>
                        )}
                        <a
                          href={item.compressedUrl}
                          download={outName}
                          className="px-3 py-1.5 rounded-lg bg-[#ffffff] hover:bg-[#e5f4ff] border border-[#e6e6e6] text-xs text-[#1e1e1e] flex items-center gap-1 transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          下载
                        </a>
                      </>
                    )}
                    <button
                      disabled={isRunning} aria-label="移除图片" onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      className="p-1.5 text-[#6e6e6e] hover:text-rose-700"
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
