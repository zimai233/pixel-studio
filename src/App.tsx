import { requestedDevice } from './mockup/devices';
import React, { Suspense, lazy, useState } from 'react';
import { Sparkles, FileDown, Scissors, Smartphone, Wrench } from 'lucide-react';
import { MattingStudio } from './components/MattingStudio';
import type { StudioTab } from './types/studio';
import type { PsEditorIncoming, PsEditorLoadMode } from './utils/psEditorBridge';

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
  ['compress', '压缩 / 转换', FileDown], ['restore', '高清修复', Sparkles], ['toolkit', 'PS 编辑', Wrench],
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
  const [mattingIncoming, setMattingIncoming] = useState<{ file: File; token: number } | null>(null);
  const [editorIncoming, setEditorIncoming] = useState<PsEditorIncoming | null>(null);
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

  const handleSendToEditor = (file: File, mode: PsEditorLoadMode = 'replace') => {
    setEditorIncoming({ file, mode, token: Date.now() });
    switchTab('toolkit');
  };

  const handleSendToMatting = (file: File) => {
    setMattingIncoming({ file, token: Date.now() });
    switchTab('matting');
  };

  return (
    <div className="min-h-screen flex flex-col workspace text-[#202132]">
      <header className="border-b border-[#e2e3ec] bg-[#ffffff]/95 backdrop-blur sticky top-0 z-20">
        <div className="max-w-[1520px] mx-auto px-2 md:px-5 h-14 flex items-center justify-between gap-4">
          <div className="hidden md:flex items-center gap-2.5">
            <img src="./pixel.svg" alt="" className="size-8"/>
            <span className="text-[15px] font-semibold tracking-tight text-[#202132]">
              Pixel Studio
            </span>
          </div>

          <nav className="grid grid-cols-5 gap-1 md:flex max-md:w-full">
            {tabs.map(([id, label, Icon]) => (
              <button key={id} onClick={() => switchTab(id)} aria-pressed={activeTab===id}
                className="px-0.5 md:px-3 py-2 rounded-lg text-[10px] sm:text-[13px] font-medium flex max-md:flex-col items-center justify-center gap-1 whitespace-nowrap text-[#676b82] border border-transparent aria-pressed:bg-[#fafafe] aria-pressed:border-[#e2e3ec] aria-pressed:text-[#5952ce]">
                <Icon className="w-4 h-4"/>{label}
              </button>
            ))}
          </nav>
          <div className="studio-status hidden lg:flex"><i/>本地处理</div>
        </div>
      </header>

      <main className="flex-1 max-w-[1520px] w-full mx-auto p-4 sm:p-5">
        <div className={activeTab === 'matting' ? 'block h-full' : 'hidden'}>
          <MattingStudio active={activeTab === 'matting'} externalFile={mattingIncoming}
            onSendToEditor={handleSendToEditor}
            onSendToRestore={handleSendToRestore}
            onSendToMockup={handleSendToMockup}
            onSendToCompress={handleSendToCompress}
          />
        </div>
        {mountedTabs.mockup && (
          <div className={activeTab === 'mockup' ? 'block h-full' : 'hidden'}>
            <Suspense
              fallback={
                <div className="h-[540px] flex items-center justify-center text-xs text-[#676b82]">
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
                <div className="h-[460px] flex items-center justify-center text-xs text-[#676b82]">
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
                onSendToEditor={handleSendToEditor}
                onSendToCompress={handleSendToCompress} onSendToMockup={handleSendToMockup}/>
            </Suspense>
          </div>
        )}
        {mountedTabs.toolkit && (
          <div className={activeTab === 'toolkit' ? 'block h-full' : 'hidden'}>
            <Suspense
              fallback={
                <div className="h-[460px] flex items-center justify-center text-xs text-[#676b82]">
                  正在加载 PS 编辑器...
                </div>
              }
            >
              <QuickToolkit
                active={activeTab === 'toolkit'}
                externalFile={editorIncoming}
                onSendToMatting={handleSendToMatting}
                onSendToRestore={handleSendToRestore}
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
