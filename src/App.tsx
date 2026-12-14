import React, { useState } from 'react';
import { FileDown, Scissors, Sparkles, Wrench } from 'lucide-react';
import { CompressAndConvert } from './components/CompressAndConvert';
import { MattingStudio } from './components/MattingStudio';
import { QuickToolkit } from './components/QuickToolkit';
import type { StudioTab } from './types/studio';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>('matting');

  return (
    <div className="min-h-screen flex flex-col bg-neutral-950 text-neutral-100">
      {/* Top Navigation */}
      <header className="border-b border-neutral-800/80 bg-neutral-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-[1600px] mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white">Pixel Studio</h1>
              <p className="text-[10px] text-neutral-400">纯前端 WebGPU AI 抠图 & 图片工坊</p>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 bg-neutral-900 p-1 rounded-xl border border-neutral-800">
            <button
              onClick={() => setActiveTab('matting')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'matting'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              AI 抠图工作台
            </button>
            <button
              onClick={() => setActiveTab('compress')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'compress'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <FileDown className="w-3.5 h-3.5" />
              压缩与转格式
            </button>
            <button
              onClick={() => setActiveTab('toolkit')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'toolkit'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              旋转 / 水印 / 打码
            </button>
          </nav>

          <div className="hidden md:flex items-center gap-2 text-[11px] text-neutral-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            100% 本地运行 · 零上传
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto p-4">
        <div className={activeTab === 'matting' ? 'block h-full' : 'hidden'}>
          <MattingStudio />
        </div>
        <div className={activeTab === 'compress' ? 'block h-full' : 'hidden'}>
          <CompressAndConvert />
        </div>
        <div className={activeTab === 'toolkit' ? 'block h-full' : 'hidden'}>
          <QuickToolkit />
        </div>
      </main>
    </div>
  );
};

export default App;
