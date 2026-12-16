import { StartPanel } from './StartPanel';
import { useEffect, useRef, useState } from 'react';
import { Download, ImagePlus, Sparkles } from 'lucide-react';
import { ImageCompare } from './ImageCompare';
import type { CanvasApplyPayload } from '../types/canvas';

interface Props {
  externalFile: File | null;
  active: boolean;
  canReplaceCanvasNode?: boolean;
  onApplyToCanvas?: (payload: CanvasApplyPayload) => void;
  onSendToEditor?: (file: File) => void;
  onSendToCompress: (file: File) => void;
  onSendToMockup: (file: File) => void;
}

export function RestoreStudio({
  externalFile,
  active,
  canReplaceCanvasNode,
  onApplyToCanvas,
  onSendToEditor,
  onSendToCompress,
  onSendToMockup,
}: Props) {
  const [file, setFile] = useState<File | null>(externalFile);
  const [source, setSource] = useState<{ url: string; width: number; height: number }>();
  const [result, setResult] = useState<{url: string; file: File}>();
  const [mode, setMode] = useState('quick');
  const [sharp, setSharp] = useState(55);
  const [noise, setNoise] = useState(32);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const runner = useRef<Worker | null>(null);
  const scale = mode === 'quick' ? 1 : mode === '4x' ? 4 : 2;
  const width = (source?.width ?? 0) * scale, height = (source?.height ?? 0) * scale;
  const oversized = width * height > 16e6 || Math.max(width, height) > 8192;
  const busy = progress !== null;
  const cancel = () => {
    runner.current?.terminate();
    runner.current = null;
    setProgress(null);
  };
  useEffect(() => { if (externalFile) setFile(externalFile); }, [externalFile]);
  useEffect(() => {
    if (!active) return;
    const paste = (e: ClipboardEvent) => {
      const image = e.clipboardData?.files[0];
      if (image?.type.startsWith('image/')) setFile(image);
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [active]);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    setSource(undefined);
    image.onload = () => setSource({ url, width: image.width, height: image.height });
    image.onerror = () => setError('无法读取图片，请换用 JPG、PNG 或 WebP');
    image.src = url;
    return () => {
      image.onload = image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);
  useEffect(() => {
    cancel();
    setError('');
    setResult(undefined);
    return () => runner.current?.terminate();
  }, [file, mode, sharp, noise]);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const start = () => {
    if (!file || !source || oversized || busy) return;
    setError('');
    setProgress(1);
    const worker = new Worker(new URL('../workers/restoreWorker.ts', import.meta.url), { type: 'module' });
    runner.current = worker;
    worker.onmessage = ({ data }) => {
      if (runner.current !== worker) return;
      if (data.progress) return setProgress(data.progress);
      cancel();
      if (data.error) return setError(data.error + '。可尝试快速增强。');
      const output = new File([data.blob], file.name.replace(/\.[^.]+$/, '') + '-HD.png', {type:'image/png'});
      setResult({ url: URL.createObjectURL(output), file: output });
    };
    worker.onerror = () => { cancel(); setError('修复引擎启动失败，请刷新重试'); };
    worker.postMessage({file, scale, ai: mode === 'ai', sharp, noise});
  };

  if (!file) return <StartPanel title="让图片更清晰" paste steps={['上传原图','选择增强或放大倍数','对比并下载']} onFiles={files=>setFile(files[0])}/>;

  return <div className="grid lg:grid-cols-12 gap-4" onDragOver={e=>e.preventDefault()} onDrop={e=>{
    e.preventDefault();
    const image = e.dataTransfer.files[0];
    if (image?.type.startsWith('image/')) setFile(image);
  }}>
    <section className="lg:col-span-8 order-first studio-card min-w-0">
      <div className="flex justify-between items-center gap-2 mb-4">
        <h2 className="text-sm font-semibold truncate">{file?.name ?? '图片预览'}</h2>
        {source && <label className="studio-option cursor-pointer shrink-0">更换图片
          <input type="file" accept="image/*" className="hidden" onChange={e=>setFile(e.target.files?.[0] ?? file)}/>
        </label>}
      </div>
      {source ? <>
        <ImageCompare original={source.url} result={result?.url} label="修复后" width={width} height={height}/>
        <p className="mt-3 text-xs text-[#007be5] tabular-nums">
          原图 {source.width} × {source.height}　→　{result ? '修复后' : '预计输出'} {width} × {height} px
          {result && ' · ' + (result.file.size/1048576).toFixed(2) + ' MB'}
        </p>
      </> : <label className="flex min-h-56 lg:min-h-[460px] flex-col items-center justify-center rounded-xl border border-dashed border-[#e6e6e6] bg-[#f5f5f5] gap-3 text-sm cursor-pointer">
        <ImagePlus size={40} strokeWidth={1.3} className="text-[#007be5]"/>
        点击上传、拖入图片或 Ctrl+V 粘贴
        <input className="hidden" type="file" accept="image/*" onChange={e=>setFile(e.target.files?.[0] ?? null)}/>
      </label>}
    </section>
    <section className="lg:col-span-4 studio-card space-y-5">
      <h2 className="font-semibold flex items-center gap-2"><Sparkles size={18} color="#0d99ff"/>高清修复</h2>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries({ quick:'原尺寸增强', '2x':'快速放大 2×', '4x':'快速放大 4×', ai:'AI 超分 2×' }).map(([k,v])=>
          <button className="studio-option" key={k} aria-pressed={mode===k} onClick={()=>setMode(k)}>{v}</button>)}
      </div>
      <p className="text-xs leading-5 text-[#007be5]">{mode==='ai'
        ? '本地 AI 分块重建细节，较大图片耗时较长。生成的细节可能与实物有差异。'
        : '保留透明背景，减少噪点并增强轮廓。文字和截图推荐原尺寸增强。'}</p>
      {([['细节锐化',sharp,setSharp],['降噪强度',noise,setNoise]] as const).map(([label,value,set])=>
        <label className="block text-xs" key={label}>{label}<span className="float-right">{value}%</span>
          <input className="w-full mt-2 accent-[#0d99ff]" type="range" value={value} onChange={e=>set(+e.target.value)}/>
        </label>)}
      <div className="flex flex-wrap items-center gap-2">
        {([['柔和',25,55],['均衡',55,32],['文字增强',84,12]] as const).map(([title,s,n])=>
          <button className="studio-option" key={title} aria-pressed={s===sharp&&n===noise}
            onClick={()=>{setSharp(s);setNoise(n);}}>{title}</button>)}
      </div>
      {(error || oversized) && <p role="alert" className="text-xs text-rose-700">
        {error || '当前输出超过 1600 万像素或单边 8192 px，请降低倍率或先缩小原图。'}</p>}
      <button onClick={busy ? cancel : start} disabled={!source||oversized}
        className="btn-tactile-primary w-full py-3 rounded-xl text-sm disabled:opacity-40">
        {busy ? '修复中 ' + progress + '% · 取消' : '开始修复'}
      </button>
      {result && <div className="grid grid-cols-2 gap-2">
        {onApplyToCanvas && <>
          <button className="btn-tactile-primary rounded-xl py-2.5 text-sm font-medium"
            onClick={()=>onApplyToCanvas({ file: result.file, mode: 'new', tag: '高清修复', title: '高清修复' })}>
            放回画布（新图）
          </button>
          {canReplaceCanvasNode ? (
            <button className="studio-option rounded-xl py-2.5 text-xs font-medium text-[#007be5]"
              onClick={()=>onApplyToCanvas({ file: result.file, mode: 'replace', tag: '高清修复', title: '高清修复' })}>
              替换画布原图
            </button>
          ) : <div />}
        </>}
        <a className="btn-tactile-dark rounded-xl py-3 text-sm col-span-2 flex items-center justify-center gap-2"
          href={result.url} download={result.file.name}><Download size={16}/>下载高清 PNG</a>
        <button className="studio-option" onClick={()=>onSendToCompress(result.file)}>发送到压缩</button>
        <button className="studio-option" onClick={()=>onSendToMockup(result.file)}>发送到样机</button>
        {onSendToEditor && <button className="studio-option col-span-2" onClick={()=>onSendToEditor(result.file)}>发送到 PS 编辑</button>}
      </div>}
      <p className="text-xs text-[#007be5]">仅在此设备处理 · <a href="./upscaler-license.txt" target="_blank" rel="noreferrer" className="underline">模型许可</a></p>
    </section>
  </div>;
}
