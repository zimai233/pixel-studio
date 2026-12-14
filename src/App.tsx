import React, { useState } from 'react';
import { FileDown, Scissors, Smartphone, Wrench } from 'lucide-react';
import { CompressAndConvert } from './components/CompressAndConvert';
import { MattingStudio } from './components/MattingStudio';
import { MockupStudio } from './components/MockupStudio';
import { QuickToolkit } from './components/QuickToolkit';
import type { StudioTab } from './types/studio';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>('matting');

  return (
    <div className="min-h-screen flex flex-col bg-[#f3f0ec] text-[#181614]">
      <header className="border-b border-[#e2dacf] bg-[#f3f0ec]/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-[1520px] mx-auto px-5 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-md bg-[#efebe6] border border-[#e2dacf] flex items-center justify-center text-[#f05a4a] font-bold text-sm shadow-2xs">
              +
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-[#181614]">
              Pixel Studio
            </span>
          </div>

          <nav className="flex items-center gap-1 bg-[#efebe6] p-1 rounded-xl border border-[#e2dacf]">
            <button
              onClick={() => setActiveTab('matting')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'matting'
                  ? 'bg-[#f3f0ec] text-[#645034] border border-[#e2dacf] shadow-2xs'
                  : 'text-[#92897d] hover:text-[#545454]'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              抠图
            </button>
            <button
              onClick={() => setActiveTab('mockup')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'mockup'
                  ? 'bg-[#f3f0ec] text-[#645034] border border-[#e2dacf] shadow-2xs'
                  : 'text-[#92897d] hover:text-[#545454]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              3D 样机
            </button>
            <button
              onClick={() => setActiveTab('compress')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'compress'
                  ? 'bg-[#f3f0ec] text-[#645034] border border-[#e2dacf] shadow-2xs'
                  : 'text-[#92897d] hover:text-[#545454]'
              }`}
            >
              <FileDown className="w-3.5 h-3.5" />
              压缩 / 转换
            </button>
            <button
              onClick={() => setActiveTab('toolkit')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                activeTab === 'toolkit'
                  ? 'bg-[#f3f0ec] text-[#645034] border border-[#e2dacf] shadow-2xs'
                  : 'text-[#92897d] hover:text-[#545454]'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              编辑工具
            </button>
          </nav>

          <div className="w-20 hidden sm:block" />
        </div>
      </header>

      <main className="flex-1 max-w-[1520px] w-full mx-auto p-4 sm:p-5">
        <div className={activeTab === 'matting' ? 'block h-full' : 'hidden'}>
          <MattingStudio />
        </div>
        <div className={activeTab === 'mockup' ? 'block h-full' : 'hidden'}>
          <MockupStudio />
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
