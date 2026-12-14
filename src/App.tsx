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
      <header className="border-b border-neutral-800/80 bg-neutral-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-[1600px] mx-auto px-4 h-13 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <span className="text-sm font-bold tracking-tight text-white">Pixel Studio</span>
          </div>

          <nav className="flex items-center gap-1 bg-neutral-900 p-1 rounded-xl border border-neutral-800">
            <button
              onClick={() => setActiveTab('matting')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'matting'
                  ? 'bg-indigo-600 text-white'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              抠图
            </button>
            <button
              onClick={() => setActiveTab('compress')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'compress'
                  ? 'bg-indigo-600 text-white'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <FileDown className="w-3.5 h-3.5" />
              压缩 / 转换
            </button>
            <button
              onClick={() => setActiveTab('toolkit')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'toolkit'
                  ? 'bg-indigo-600 text-white'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              编辑工具
            </button>
          </nav>

          <div className="w-20 hidden sm:block" />
        </div>
      </header>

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
