import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Clock,
  FileDown,
  FilePlus2,
  FolderKanban,
  FolderOpen,
  Layers,
  Moon,
  Paintbrush,
  Pencil,
  Scissors,
  Settings2,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  ensureRasterImageFile,
  exportSelectionFromArtCraft,
  isArtCraftMessage,
  sendFileToArtCraft,
  setArtCraftTheme,
} from '../utils/artcraftBridge';
import {
  loadCanvasTheme,
  saveCanvasTheme,
  type CanvasUiTheme,
} from '../utils/canvasTheme';
import {
  createProjectEntry,
  formatProjectTime,
  loadProjects,
  removeProjectFromList,
  renameProjectInList,
  saveProjects,
  type ProjectEntry,
  type ProjectKind,
} from '../utils/projectHistory';
import {
  loadAiProviderConfig,
  type AiImageProviderConfig,
} from '../services/aiImageGenerator';
import type { CanvasApplyPayload } from '../types/canvas';
import {
  CanvasInlineToolPanel,
  type InlinePanelState,
  type InlineTargetNode,
} from './CanvasInlineToolPanel';
import { StudioModal } from './StudioModal';

const MockupStudio = lazy(() =>
  import('./MockupStudio').then((m) => ({ default: m.MockupStudio }))
);

type WorkspaceKind = 'figcraft' | 'ps' | 'mockup';

async function fileToInlineTarget(rawFile: File): Promise<InlineTargetNode> {
  const file = await ensureRasterImageFile(rawFile);
  const url = URL.createObjectURL(file);
  const dims = await new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || img.width || 512,
        height: img.naturalHeight || img.height || 512,
      });
    img.onerror = () => resolve({ width: 512, height: 512 });
    img.src = url;
  });
  return {
    id: `asset-${Date.now()}`,
    title: file.name.replace(/\.[^.]+$/, '') || '画布素材',
    file,
    url,
    naturalWidth: dims.width,
    naturalHeight: dims.height,
  };
}

export const UnifiedStudio: React.FC = () => {
  const [initialTheme] = useState<CanvasUiTheme>(() => loadCanvasTheme());
  const [uiTheme, setUiTheme] = useState<CanvasUiTheme>(initialTheme);
  const isDark = uiTheme === 'dark';

  const [workspace, setWorkspace] = useState<WorkspaceKind>('figcraft');
  const [figReady, setFigReady] = useState(false);
  const [psMounted, setPsMounted] = useState(false);
  const [psReady, setPsReady] = useState(false);

  const [projects, setProjects] = useState<ProjectEntry[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string>(() => loadProjects()[0]?.id ?? 'default-design');
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [editingProjId, setEditingProjId] = useState<string | null>(null);
  const [projNameDraft, setProjNameDraft] = useState('');

  const [figCapturedFile, setFigCapturedFile] = useState<File | null>(null);
  const [psCapturedFile, setPsCapturedFile] = useState<File | null>(null);
  const [mockupFile, setMockupFile] = useState<{ file: File; token: number } | null>(null);

  const [aiConfig, setAiConfig] = useState<AiImageProviderConfig>(() => loadAiProviderConfig());
  const [toolPanel, setToolPanel] = useState<InlinePanelState | null>(null);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const figIframeRef = useRef<HTMLIFrameElement | null>(null);
  const psIframeRef = useRef<HTMLIFrameElement | null>(null);
  const pendingPsFilesRef = useRef<File[]>([]);
  const pendingFigFilesRef = useRef<File[]>([]);
  const aiMenuRef = useRef<HTMLDivElement | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const warmedRef = useRef(false);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    document.documentElement.style.colorScheme = uiTheme;
  }, [uiTheme]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!aiMenuOpen && !projectMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (aiMenuOpen && aiMenuRef.current && !aiMenuRef.current.contains(t)) {
        setAiMenuOpen(false);
      }
      if (projectMenuOpen && projectMenuRef.current && !projectMenuRef.current.contains(t)) {
        setProjectMenuOpen(false);
        setEditingProjId(null);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [aiMenuOpen, projectMenuOpen]);

  // Pre-boot PhotoCraft silently in background right after FigCraft renders so switching to PS is instant
  useEffect(() => {
    if (!figReady || warmedRef.current) return;
    warmedRef.current = true;
    const timer = window.setTimeout(() => {
      setPsMounted(true);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [figReady]);

  const pushToFigCraft = useCallback(
    (file: File) => {
      setWorkspace('figcraft');
      if (figReady && figIframeRef.current) {
        sendFileToArtCraft(figIframeRef.current, file);
        notify(`已放入画布：${file.name}`);
      } else {
        pendingFigFilesRef.current.push(file);
      }
    },
    [figReady, notify]
  );

  const pushToPhotoCraft = useCallback(
    async (rawFile: File) => {
      const file = await ensureRasterImageFile(rawFile);
      setPsMounted(true);
      setWorkspace('ps');
      if (psReady && psIframeRef.current) {
        sendFileToArtCraft(psIframeRef.current, file);
        notify(`已在 PS 中打开：${file.name}`);
      } else {
        pendingPsFilesRef.current.push(file);
      }
    },
    [psReady, notify]
  );

  const pushToMockup = useCallback(
    async (rawFile?: File | null) => {
      if (rawFile) {
        const file = await ensureRasterImageFile(rawFile);
        setMockupFile({ file, token: Date.now() });
      }
      setWorkspace('mockup');
    },
    []
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const isFig =
        figIframeRef.current?.contentWindow &&
        event.source === figIframeRef.current.contentWindow;
      const isPs =
        psIframeRef.current?.contentWindow &&
        event.source === psIframeRef.current.contentWindow;
      if (!isFig && !isPs) return;

      if (isFig && isArtCraftMessage(event.data, 'figcraft')) {
        if (event.data.type === 'artcraft:ready') {
          setFigReady(true);
          setArtCraftTheme(figIframeRef.current, uiTheme);
          if (pendingFigFilesRef.current.length > 0) {
            const list = pendingFigFilesRef.current.splice(0);
            list.forEach((f) => sendFileToArtCraft(figIframeRef.current, f));
          }
        } else if (
          event.data.type === 'artcraft:selection-captured' ||
          event.data.type === 'artcraft:exported'
        ) {
          setFigCapturedFile(event.data.file);
          if (event.data.target === 'ps') {
            void pushToPhotoCraft(event.data.file);
          } else if (event.data.target === 'mockup') {
            void pushToMockup(event.data.file);
          }
        } else if (event.data.type === 'artcraft:error') {
          notify(event.data.message);
        }
      } else if (isPs && isArtCraftMessage(event.data, 'photocraft')) {
        if (event.data.type === 'artcraft:ready') {
          setPsReady(true);
          setArtCraftTheme(psIframeRef.current, uiTheme);
          if (pendingPsFilesRef.current.length > 0) {
            const list = pendingPsFilesRef.current.splice(0);
            list.forEach((f) => sendFileToArtCraft(psIframeRef.current, f));
          }
        } else if (
          event.data.type === 'artcraft:exported' ||
          event.data.type === 'artcraft:selection-captured'
        ) {
          setPsCapturedFile(event.data.file);
          notify(`已同步 PS 导出：${event.data.filename}`);
        } else if (event.data.type === 'artcraft:error') {
          notify(event.data.message);
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [notify, uiTheme, pushToPhotoCraft, pushToMockup]);

  const handleToggleTheme = () => {
    const next: CanvasUiTheme = isDark ? 'light' : 'dark';
    setUiTheme(next);
    saveCanvasTheme(next);
    setArtCraftTheme(figIframeRef.current, next);
    setArtCraftTheme(psIframeRef.current, next);
  };

  const handleCreateProject = (kind: ProjectKind) => {
    const label =
      kind === 'design' ? '新设计稿' : kind === 'ps' ? '新修图项目' : '新样机项目';
    const next = createProjectEntry(`${label} ${projects.length + 1}`, kind);
    setProjects((prev) => [next, ...prev]);
    setActiveProjectId(next.id);
    setProjectMenuOpen(false);
    if (kind === 'ps') {
      setPsMounted(true);
      setWorkspace('ps');
    } else if (kind === 'mockup') {
      setWorkspace('mockup');
    } else {
      setWorkspace('figcraft');
    }
    notify(`已新建：${next.name}`);
  };

  const handleOpenProject = (proj: ProjectEntry) => {
    setActiveProjectId(proj.id);
    setProjects((prev) =>
      prev.map((p) => (p.id === proj.id ? { ...p, updatedAt: Date.now() } : p))
    );
    setProjectMenuOpen(false);
    if (proj.kind === 'ps') {
      setPsMounted(true);
      setWorkspace('ps');
    } else if (proj.kind === 'mockup') {
      setWorkspace('mockup');
    } else {
      setWorkspace('figcraft');
    }
  };

  const openToolWithFile = async (
    kind: 'matting' | 'restore' | 'compress',
    rawFile?: File | null
  ) => {
    setAiMenuOpen(false);
    if (!rawFile) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = kind === 'compress';
      input.onchange = async () => {
        const files = input.files ? Array.from(input.files) : [];
        if (files.length === 0) return;
        const targets = await Promise.all(files.map(fileToInlineTarget));
        if (kind === 'compress') {
          setToolPanel({ kind: 'compress', nodes: targets });
        } else {
          setToolPanel({ kind, node: targets[0] });
        }
      };
      input.click();
      return;
    }
    const target = await fileToInlineTarget(rawFile);
    if (kind === 'compress') {
      setToolPanel({ kind: 'compress', nodes: [target] });
    } else {
      setToolPanel({ kind, node: target });
    }
  };

  const handleToolApply = (_sourceId: string | null, payload: CanvasApplyPayload) => {
    setToolPanel(null);
    if (workspace === 'ps') {
      void pushToPhotoCraft(payload.file);
    } else {
      pushToFigCraft(payload.file);
    }
  };

  const pillCls = isDark
    ? 'bg-[#2c2c2c]/95 border-[#3e3e3e] text-[#f5f5f5] shadow-[0_8px_28px_rgba(0,0,0,0.48),0_0_0_0.5px_rgba(255,255,255,0.08)]'
    : 'bg-[#ffffff]/95 border-[#e6e6e6] text-[#1e1e1e] shadow-[0_4px_20px_rgba(0,0,0,0.10),0_0_0_0.5px_rgba(0,0,0,0.06)]';
  const mutedCls = isDark ? 'text-[#a3a3a3]' : 'text-[#6e6e6e]';
  const hoverItemCls = isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]';
  const iconBadgeCls = isDark
    ? 'w-6 h-6 rounded-[6px] bg-[#0d99ff]/18 text-[#7cc4fa] flex items-center justify-center shrink-0'
    : 'w-6 h-6 rounded-[6px] bg-[#e5f4ff] text-[#007be5] flex items-center justify-center shrink-0';

  const activeCapture =
    workspace === 'figcraft'
      ? figCapturedFile
      : workspace === 'ps'
        ? psCapturedFile
        : null;

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden select-none ${
        isDark ? 'canvas-dark bg-[#1e1e1e] text-[#f5f5f5]' : 'bg-[#f5f5f5] text-[#1e1e1e]'
      }`}
    >
      {/* 1. Primary Canvas: FigCraft */}
      <div
        hidden={workspace !== 'figcraft'}
        className={`fixed inset-0 z-10 ${isDark ? 'bg-[#2c2c2c]' : 'bg-[#f5f5f5]'}`}
      >
        {!figReady && (
          <div
            className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 text-xs ${
              isDark ? 'bg-[#1e1e1e] text-[#a3a3a3]' : 'bg-[#f5f5f5] text-[#6e6e6e]'
            }`}
          >
            <div className="w-6 h-6 rounded-full border-2 border-[#0d99ff] border-t-transparent animate-spin" />
            <span>正在加载设计画布…</span>
          </div>
        )}
        <iframe
          ref={figIframeRef}
          src={`./figcraft/index.html?control&theme=${initialTheme}`}
          title="设计画布"
          className="w-full h-full border-0 block"
          allow="clipboard-read; clipboard-write"
        />
      </div>

      {/* 2. PS Studio: PhotoCraft */}
      {psMounted && (
        <div
          hidden={workspace !== 'ps'}
          className={`fixed inset-0 z-10 ${isDark ? 'bg-[#1e1e1e]' : 'bg-[#262626]'}`}
        >
          {!psReady && (
            <div
              className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 text-xs ${
                isDark ? 'bg-[#1e1e1e] text-[#a3a3a3]' : 'bg-[#f5f5f5] text-[#6e6e6e]'
              }`}
            >
              <div className="w-6 h-6 rounded-full border-2 border-[#0d99ff] border-t-transparent animate-spin" />
              <span>正在加载 PS 精修工作台…</span>
            </div>
          )}
          <iframe
            ref={psIframeRef}
            src={`./photocraft/index.html?theme=${initialTheme}`}
            title="PS 精修"
            className="w-full h-full border-0 block"
            allow="clipboard-read; clipboard-write"
          />
        </div>
      )}

      {/* 3. Fullscreen 3D Mockup Studio */}
      {workspace === 'mockup' && (
        <div
          className={`fixed inset-0 z-20 pt-14 px-3 pb-3 overflow-hidden ${
            isDark ? 'bg-[#1e1e1e]' : 'bg-[#f5f5f5]'
          }`}
        >
          <Suspense
            fallback={
              <div className="h-full flex items-center justify-center text-xs text-[#6e6e6e]">
                正在加载 3D 样机…
              </div>
            }
          >
            <MockupStudio
              active
              uiTheme={uiTheme}
              externalFile={mockupFile}
              onApplyToCanvas={(payload) => pushToFigCraft(payload.file)}
            />
          </Suspense>
        </div>
      )}

      {/* TOP-LEFT HOME: Project Management Only */}
      <div ref={projectMenuRef} className="fixed top-2.5 left-2.5 z-40">
        <button
          type="button"
          onClick={() => setProjectMenuOpen((v) => !v)}
          className={`h-9 pl-1.5 pr-2.5 rounded-[12px] border backdrop-blur-md flex items-center gap-2 text-[11px] font-medium transition ${pillCls}`}
        >
          <span className={iconBadgeCls}>
            <FolderKanban className="w-3.5 h-3.5" strokeWidth={1.9} />
          </span>
          <span className="max-w-[120px] truncate">{activeProject?.name ?? '项目管理'}</span>
          <ChevronDown className="w-3 h-3 opacity-65" />
        </button>

        {projectMenuOpen && (
          <div
            className={`mt-1.5 w-72 rounded-[14px] border p-2 space-y-2 text-[11px] backdrop-blur-md ${pillCls}`}
          >
            <div className="flex items-center justify-between px-1">
              <span className="font-semibold text-xs">项目管理</span>
              <span className={`text-[10px] ${mutedCls}`}>{projects.length} 个项目</span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => handleCreateProject('design')}
                className={`p-2 rounded-[8px] border flex flex-col items-center gap-1 transition ${
                  isDark ? 'border-[#3e3e3e] bg-[#383838] hover:border-[#0d99ff]' : 'border-[#e6e6e6] bg-[#f5f5f5] hover:border-[#0d99ff]'
                }`}
              >
                <FilePlus2 className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>新建设计</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreateProject('ps')}
                className={`p-2 rounded-[8px] border flex flex-col items-center gap-1 transition ${
                  isDark ? 'border-[#3e3e3e] bg-[#383838] hover:border-[#0d99ff]' : 'border-[#e6e6e6] bg-[#f5f5f5] hover:border-[#0d99ff]'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>新建修图</span>
              </button>
              <label
                className={`p-2 rounded-[8px] border flex flex-col items-center gap-1 cursor-pointer transition ${
                  isDark ? 'border-[#3e3e3e] bg-[#383838] hover:border-[#0d99ff]' : 'border-[#e6e6e6] bg-[#f5f5f5] hover:border-[#0d99ff]'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>导入文件</span>
                <input
                  type="file"
                  accept="image/*,.svg,.fig,.psd,.json"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = e.target.files ? Array.from(e.target.files) : [];
                    files.forEach((f) => {
                      if (/\.psd$/i.test(f.name) || workspace === 'ps') {
                        void pushToPhotoCraft(f);
                      } else {
                        pushToFigCraft(f);
                      }
                    });
                    setProjectMenuOpen(false);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>

            <div className={`border-t pt-1.5 max-h-56 overflow-y-auto space-y-0.5 ${isDark ? 'border-[#3c3c3c]' : 'border-[#ebebeb]'}`}>
              {projects.map((proj) => {
                const isActive = proj.id === activeProjectId;
                return (
                  <div
                    key={proj.id}
                    onClick={() => handleOpenProject(proj)}
                    className={`group flex items-center gap-2 px-2 py-1.5 rounded-[8px] cursor-pointer transition ${
                      isActive
                        ? isDark
                          ? 'bg-[#1f3952] text-[#f5f5f5]'
                          : 'bg-[#e5f4ff] text-[#1e1e1e]'
                        : hoverItemCls
                    }`}
                  >
                    <span className={iconBadgeCls}>
                      {proj.kind === 'ps' ? (
                        <Paintbrush className="w-3.5 h-3.5" />
                      ) : proj.kind === 'mockup' ? (
                        <Smartphone className="w-3.5 h-3.5" />
                      ) : (
                        <Layers className="w-3.5 h-3.5" />
                      )}
                    </span>

                    <div className="flex-1 min-w-0">
                      {editingProjId === proj.id ? (
                        <input
                          autoFocus
                          value={projNameDraft}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setProjNameDraft(e.target.value)}
                          onBlur={() => {
                            setProjects((prev) => renameProjectInList(prev, proj.id, projNameDraft));
                            setEditingProjId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              setProjects((prev) => renameProjectInList(prev, proj.id, projNameDraft));
                              setEditingProjId(null);
                            } else if (e.key === 'Escape') {
                              setEditingProjId(null);
                            }
                          }}
                          className="w-full px-1.5 py-0.5 rounded-[6px] border border-[#0d99ff] text-[11px] outline-none"
                        />
                      ) : (
                        <>
                          <p className="font-medium truncate">{proj.name}</p>
                          <p className={`text-[10px] flex items-center gap-1 ${mutedCls}`}>
                            <Clock className="w-2.5 h-2.5" />
                            {formatProjectTime(proj.updatedAt)}
                          </p>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        title="重命名"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingProjId(proj.id);
                          setProjNameDraft(proj.name);
                        }}
                        className={`p-1 rounded-[6px] ${mutedCls} hover:text-[#0d99ff]`}
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {projects.length > 1 && (
                        <button
                          type="button"
                          title="删除"
                          onClick={(e) => {
                            e.stopPropagation();
                            setProjects((prev) => {
                              const next = removeProjectFromList(prev, proj.id);
                              if (activeProjectId === proj.id && next[0]) {
                                setActiveProjectId(next[0].id);
                              }
                              return next;
                            });
                          }}
                          className={`p-1 rounded-[6px] ${mutedCls} hover:text-rose-500`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* TOP-CENTER: Unified Workspace Dock */}
      <div
        className={`fixed top-2.5 left-1/2 -translate-x-1/2 z-40 h-9 flex items-center gap-1 p-1 rounded-[12px] border backdrop-blur-md text-[11px] ${pillCls}`}
      >
        <button
          type="button"
          onClick={() => setWorkspace('figcraft')}
          className={`h-7 px-2.5 rounded-[8px] flex items-center gap-1.5 font-medium transition ${
            workspace === 'figcraft'
              ? 'bg-[#0d99ff] text-white font-semibold'
              : hoverItemCls
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>设计画布</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (workspace === 'figcraft' && figReady) {
              exportSelectionFromArtCraft(figIframeRef.current, 'ps');
            } else {
              setPsMounted(true);
              setWorkspace('ps');
            }
          }}
          title="将选中画板/图形送入 PS 编辑，或切换 PS 工作台"
          className={`h-7 px-2.5 rounded-[8px] flex items-center gap-1.5 font-medium transition ${
            workspace === 'ps'
              ? 'bg-[#0d99ff] text-white font-semibold'
              : hoverItemCls
          }`}
        >
          <Paintbrush className="w-3.5 h-3.5" />
          <span>{workspace === 'figcraft' ? '送入 PS' : 'PS 精修'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (workspace === 'figcraft' && figReady && !activeCapture) {
              exportSelectionFromArtCraft(figIframeRef.current, 'mockup');
            } else {
              void pushToMockup(activeCapture);
            }
          }}
          className={`h-7 px-2.5 rounded-[8px] flex items-center gap-1.5 font-medium transition ${
            workspace === 'mockup'
              ? 'bg-[#0d99ff] text-white font-semibold'
              : hoverItemCls
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>3D 样机</span>
        </button>

        <span className={`w-px h-4 mx-0.5 ${isDark ? 'bg-[#3e3e3e]' : 'bg-[#e6e6e6]'}`} />

        {/* AI Tools Dropdown */}
        <div ref={aiMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setAiMenuOpen((v) => !v)}
            className={`h-7 px-2.5 rounded-[8px] flex items-center gap-1 font-medium transition ${hoverItemCls}`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span>AI 工具</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {aiMenuOpen && (
            <div
              className={`absolute right-0 top-full mt-1.5 w-44 rounded-[12px] border p-1 space-y-0.5 text-[11px] backdrop-blur-md ${pillCls}`}
            >
              <button
                type="button"
                onClick={() => {
                  setAiMenuOpen(false);
                  setToolPanel({ kind: 'ai', mode: 'txt2img', node: null });
                }}
                className={`w-full px-2 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <span className={iconBadgeCls}><Sparkles className="w-3.5 h-3.5" /></span>
                <span>AI 生图</span>
              </button>
              <button
                type="button"
                onClick={() => void openToolWithFile('matting', activeCapture)}
                className={`w-full px-2 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <span className={iconBadgeCls}><Scissors className="w-3.5 h-3.5" /></span>
                <span>AI 抠图</span>
              </button>
              <button
                type="button"
                onClick={() => void openToolWithFile('restore', activeCapture)}
                className={`w-full px-2 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <span className={iconBadgeCls}><Wand2 className="w-3.5 h-3.5" /></span>
                <span>高清修复</span>
              </button>
              <button
                type="button"
                onClick={() => void openToolWithFile('compress', activeCapture)}
                className={`w-full px-2 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <span className={iconBadgeCls}><FileDown className="w-3.5 h-3.5" /></span>
                <span>格式压缩</span>
              </button>
              <div className={`my-1 border-t ${isDark ? 'border-[#3c3c3c]' : 'border-[#ebebeb]'}`} />
              <button
                type="button"
                onClick={() => {
                  setAiMenuOpen(false);
                  setToolPanel({ kind: 'ai-settings' });
                }}
                className={`w-full px-2 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition ${hoverItemCls}`}
              >
                <Settings2 className={`w-3.5 h-3.5 ml-1 ${mutedCls}`} />
                <span>接口设置</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleToggleTheme}
          title={isDark ? '切换浅色' : '切换深色'}
          className={`h-7 w-7 rounded-[8px] flex items-center justify-center transition ${hoverItemCls}`}
        >
          {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Contextual Bridge Bar */}
      {activeCapture && workspace !== 'mockup' && (
        <div
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 p-1 rounded-[12px] border backdrop-blur-md text-[11px] ${pillCls}`}
        >
          <span className={`px-2 font-medium truncate max-w-[130px] ${mutedCls}`}>
            {activeCapture.name}
          </span>
          <ArrowRight className={`w-3 h-3 shrink-0 ${mutedCls}`} />

          {workspace === 'figcraft' ? (
            <button
              type="button"
              onClick={() => void pushToPhotoCraft(activeCapture)}
              className="h-7 px-2.5 rounded-[8px] bg-[#0d99ff] hover:bg-[#007be5] text-white font-semibold flex items-center gap-1"
            >
              <Paintbrush className="w-3.5 h-3.5" />
              <span>送入 PS 编辑</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => pushToFigCraft(activeCapture)}
              className="h-7 px-2.5 rounded-[8px] bg-[#0d99ff] hover:bg-[#007be5] text-white font-semibold flex items-center gap-1"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>放回画布</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void pushToMockup(activeCapture)}
            className={`h-7 px-2 rounded-[8px] flex items-center gap-1 transition ${hoverItemCls}`}
          >
            <Smartphone className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span>3D 样机</span>
          </button>

          <button
            type="button"
            onClick={() => void openToolWithFile('matting', activeCapture)}
            className={`h-7 px-2 rounded-[8px] flex items-center gap-1 transition ${hoverItemCls}`}
          >
            <Scissors className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span>抠图</span>
          </button>

          <button
            type="button"
            onClick={() => void openToolWithFile('restore', activeCapture)}
            className={`h-7 px-2 rounded-[8px] flex items-center gap-1 transition ${hoverItemCls}`}
          >
            <Wand2 className="w-3.5 h-3.5 text-[#0d99ff]" />
            <span>修复</span>
          </button>

          <button
            type="button"
            onClick={() =>
              workspace === 'figcraft' ? setFigCapturedFile(null) : setPsCapturedFile(null)
            }
            aria-label="关闭"
            className={`h-7 w-7 rounded-[8px] flex items-center justify-center transition ${hoverItemCls} ${mutedCls}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* AI & Raster Tools Modal */}
      <StudioModal
        open={Boolean(toolPanel)}
        title={
          toolPanel?.kind === 'ai'
            ? 'AI 生图'
            : toolPanel?.kind === 'ai-settings'
              ? '接口设置'
              : toolPanel?.kind === 'matting'
                ? 'AI 抠图'
                : toolPanel?.kind === 'restore'
                  ? '高清修复'
                  : '格式压缩'
        }
        maxWidthClass="max-w-lg"
        uiTheme={uiTheme}
        onClose={() => setToolPanel(null)}
      >
        {toolPanel && (
          <CanvasInlineToolPanel
            embedded
            panel={toolPanel}
            uiTheme={uiTheme}
            aiConfig={aiConfig}
            onSaveAiConfig={setAiConfig}
            onSwitchPanel={setToolPanel}
            onApplyToCanvas={handleToolApply}
            onAiGenerated={(result) => {
              setToolPanel(null);
              result.items.forEach((item) => {
                if (workspace === 'ps') void pushToPhotoCraft(item.file);
                else pushToFigCraft(item.file);
              });
            }}
          />
        )}
      </StudioModal>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-[#1e1e1e]/95 border border-white/10 text-white text-xs font-medium shadow-lg pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
};
