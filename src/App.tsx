import { requestedDevice } from './mockup/devices';
import React, { Suspense, lazy, useState } from 'react';
import { Sparkles, FileDown, Scissors, Smartphone, Wrench } from 'lucide-react';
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

const RestoreStudio = lazy(() => import('./components/RestoreStudio').then(m => ({ default: m.RestoreStudio })));
const tabs = [
  ['matting', '抠图', Scissors], ['mockup', '3D 样机', Smartphone],
  ['compress', '压缩 / 转换', FileDown], ['restore', '高清修复', Sparkles], ['toolkit', '编辑工具', Wrench],
] as const;
function initialTab(): StudioTab {
  if (requestedDevice()) return 'mockup';
  const tab = new URLSearchParams(location.search).get('tool');
  return tabs.find(([id]) => tab === id)?.[0] ?? 'matting';
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>(initialTab);
  const [mountedTabs, setMountedTabs] = useState<Record<StudioTab, boolean>>({
    matting: true, mockup: activeTab === 'mockup', compress: activeTab === 'compress',
    toolkit: activeTab === 'toolkit', restore: activeTab === 'restore',
  });
  const [restoreIncoming, setRestoreIncoming] = useState<File | null>(null);
  const [mockupIncoming, setMockupIncoming] = useState<{ file: File; token: number } | null>(null);
  const [compressIncoming, setCompressIncoming] = useState<{ file: File; token: number } | null>(null);

  const switchTab = (tab: StudioTab) => {
    const url = new URL(window.location.href);
    if (tab !== 'mockup') {
      url.searchParams.delete('device');
      url.searchParams.delete('angle');
    }
    if (tab === 'matting') url.searchParams.delete('tool');
    else url.searchParams.set('tool', tab);
    window.history.replaceState(null, '', url);
    window.scrollTo(0, 0);
    setActiveTab(tab);
    setMountedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  };

  const handleSendToMockup = (file: File) => {
    setMockupIncoming({ file, token: Date.now() });
    switchTab('mockup');
  };

  const handleSendToRestore = (file: File) => {
    setRestoreIncoming(file);
    switchTab('restore');
  };

  const handleSendToCompress = (file: File) => {
    setCompressIncoming({ file, token: Date.now() });
    switchTab('compress');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f3f0ec] text-[#181614]">
      <header className="border-b border-[#e2dacf] bg-[#f3f0ec]/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-[1520px] mx-auto px-2 md:px-5 h-14 flex items-center justify-between gap-4">
          <div className="hidden md:flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-md bg-[#efebe6] border border-[#e2dacf] flex items-center justify-center text-[#f05a4a] font-bold text-sm shadow-2xs">
              +
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-[#181614]">
              Pixel Studio
            </span>
          </div>

          <nav className="grid grid-cols-5 gap-0.5 sm:flex bg-[#efebe6] p-1 rounded-xl border border-[#e2dacf] max-md:w-full">
            {tabs.map(([id, label, Icon]) => (
              <button key={id} onClick={() => switchTab(id)} aria-pressed={activeTab===id}
                className="px-0.5 md:px-3 py-1 rounded-lg text-[10px] sm:text-xs font-medium flex max-md:flex-col items-center justify-center gap-1 whitespace-nowrap text-[#75695b] border border-transparent aria-pressed:bg-[#faf8f4] aria-pressed:border-[#ded5ca] aria-pressed:text-[#543c1f]">
                <Icon className="w-4 h-4"/>{label}
              </button>
            ))}
          </nav>
          <div className="w-20 hidden md:block" />
        </div>
      </header>

      <main className="flex-1 max-w-[1520px] w-full mx-auto p-4 sm:p-5">
        <div className={activeTab === 'matting' ? 'block h-full' : 'hidden'}>
          <MattingStudio active={activeTab === 'matting'} onSendToRestore={handleSendToRestore}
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
              <MockupStudio active={activeTab === 'mockup'} externalFile={mockupIncoming} />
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
        {mountedTabs.restore && (
          <div className={activeTab === 'restore' ? 'block h-full' : 'hidden'}>
            <Suspense fallback={<p>正在加载高清修复工具…</p>}>
              <RestoreStudio active={activeTab === 'restore'} externalFile={restoreIncoming}
                onSendToCompress={handleSendToCompress} onSendToMockup={handleSendToMockup}/>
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
              <QuickToolkit onSendToRestore={handleSendToRestore}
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
