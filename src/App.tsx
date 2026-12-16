import { requestedDevice } from './mockup/devices';
import React, { Suspense, lazy, useState } from 'react';
import { FileDown, Scissors, Smartphone, Wrench } from 'lucide-react';
import { MattingStudio } from './components/MattingStudio';
import type { StudioTab } from './types/studio';

const MockupStudio = lazy(() =>
  import('./components/MockupStudio').then((m) => ({ default: m.MockupStudio }))
);
const CompressAndConvert = lazy(() =>
  import('./components/CompressAndConvert').then((m) => ({ default: m.CompressAndConvert }))
);
const QuickToolkit = lazy(() =>
  import('./components/QuickToolkit').then((m) => ({ default: m.QuickToolkit }))
);

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>(() => requestedDevice() ? 'mockup' : 'matting');
  const [mountedTabs, setMountedTabs] = useState<Record<StudioTab, boolean>>({
    matting: true,
    mockup: activeTab === 'mockup',
    compress: false,
    toolkit: false,
  });
  const [mockupIncoming, setMockupIncoming] = useState<{ file: File; token: number } | null>(null);
  const [compressIncoming, setCompressIncoming] = useState<{ file: File; token: number } | null>(null);

  const switchTab = (tab: StudioTab) => {
    if (tab !== 'mockup' && requestedDevice()) {
      const url = new URL(window.location.href);
      url.searchParams.delete('device');
      window.history.replaceState(null, '', url);
    }
    setActiveTab(tab);
    setMountedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  };

  const handleSendToMockup = (file: File) => {
    setMockupIncoming({ file, token: Date.now() });
    switchTab('mockup');
  };

  const handleSendToCompress = (file: File) => {
    setCompressIncoming({ file, token: Date.now() });
    switchTab('compress');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f3f0ec] text-[#181614]">
      <header className="border-b border-[#e2dacf] bg-[#f3f0ec]/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-[1520px] mx-auto px-5 h-14 flex items-center justify-between gap-4">
          <div className="hidden sm:flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-md bg-[#efebe6] border border-[#e2dacf] flex items-center justify-center text-[#f05a4a] font-bold text-sm shadow-2xs">
              +
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-[#181614]">
              Pixel Studio
            </span>
          </div>

          <nav className="flex max-sm:mx-auto max-sm:overflow-auto max-sm:[&>button]:px-2 max-sm:[&>button]:whitespace-nowrap items-center gap-1 bg-[#efebe6] p-1 rounded-xl border border-[#e2dacf]">
            <button
              onClick={() => switchTab('matting')}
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
              onClick={() => switchTab('mockup')}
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
              onClick={() => switchTab('compress')}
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
              onClick={() => switchTab('toolkit')}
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
          <MattingStudio
            onSendToMockup={handleSendToMockup}
            onSendToCompress={handleSendToCompress}
          />
        </div>
        {mountedTabs.mockup && (
          <div className={activeTab === 'mockup' ? 'block h-full' : 'hidden'}>
            <Suspense
              fallback={
                <div className="h-[540px] flex items-center justify-center text-xs text-[#92897d]">
                  正在加载 3D 样机引擎...
                </div>
              }
            >
              <MockupStudio externalFile={mockupIncoming} />
            </Suspense>
          </div>
        )}
        {mountedTabs.compress && (
          <div className={activeTab === 'compress' ? 'block h-full' : 'hidden'}>
            <Suspense
              fallback={
                <div className="h-[460px] flex items-center justify-center text-xs text-[#92897d]">
                  正在加载压缩转换模块...
                </div>
              }
            >
              <CompressAndConvert externalFile={compressIncoming} />
            </Suspense>
          </div>
        )}
        {mountedTabs.toolkit && (
          <div className={activeTab === 'toolkit' ? 'block h-full' : 'hidden'}>
            <Suspense
              fallback={
                <div className="h-[460px] flex items-center justify-center text-xs text-[#92897d]">
                  正在加载编辑工具...
                </div>
              }
            >
              <QuickToolkit
                onSendToMockup={handleSendToMockup}
                onSendToCompress={handleSendToCompress}
              />
            </Suspense>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
