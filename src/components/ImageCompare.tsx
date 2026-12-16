import { useState } from 'react';
import { ChevronsLeftRight } from 'lucide-react';

export function ImageCompare({ original, result, label, width, height }: {
  original: string; result?: string; label: string; width: number; height: number;
}) {
  const [split, setSplit] = useState(50);
  const [actual, setActual] = useState(false);
  return (
    <div className="min-w-0">
      <div className="flex justify-between items-center gap-3 text-xs text-[#5952ce] mb-2">
        <span>{result ? '左右拖动分隔线对比细节' : '原图预览'}</span>
        <button className="studio-option" aria-pressed={actual} onClick={() => setActual(!actual)}>
          {actual ? '适应窗口' : '100% 查看'}
        </button>
      </div>
      <div className="bg-checkerboard overflow-auto max-h-[56vh] rounded-xl border border-[#e2e3ec]">
        <div className="relative mx-auto overflow-hidden" style={{
          width: actual ? width : '100%', aspectRatio: width / height,
          maxWidth: actual ? undefined : 'calc(55vh * ' + width / height + ')',
        }}>
          <img src={original} alt="原图" className="absolute inset-0 w-full h-full" draggable={false}/>
          {result && <>
            <div className="absolute inset-0 bg-checkerboard" style={{ clipPath: 'inset(0 0 0 ' + split + '%)' }}>
              <img src={result} alt={label} className="w-full h-full" draggable={false}/>
            </div>
            <div className="absolute top-0 bottom-0 w-0.5 bg-white shadow-lg" style={{left: split + '%'}}>
              <ChevronsLeftRight className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full w-8 h-8 bg-white shadow-md p-1.5"/>
            </div>
            <span className="absolute left-2 top-2 text-xs text-white bg-black/60 px-2 py-1 rounded-md">原图</span>
            <span className="absolute right-2 top-2 text-xs text-white bg-black/60 px-2 py-1 rounded-md">{label}</span>
            <input aria-label="拖动对比" type="range" className="absolute inset-0 opacity-0 cursor-ew-resize w-full h-full"
              value={split} onChange={e=>setSplit(+e.target.value)}/>
          </>}
        </div>
      </div>
    </div>
  );
}
