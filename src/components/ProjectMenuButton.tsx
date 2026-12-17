import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Clock,
  FilePlus2,
  FolderKanban,
  FolderOpen,
  Layers,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { CanvasUiTheme } from '../utils/canvasTheme';
import {
  createProjectEntry,
  formatProjectTime,
  loadProjects,
  removeProjectFromList,
  renameProjectInList,
  saveProjects,
  type ProjectEntry,
} from '../utils/projectHistory';

export interface ProjectMenuButtonProps {
  uiTheme: CanvasUiTheme;
  onNewProject: (name: string) => void;
  onImportFiles: (files: File[]) => void;
}

export const ProjectMenuButton: React.FC<ProjectMenuButtonProps> = ({
  uiTheme,
  onNewProject,
  onImportFiles,
}) => {
  const isDark = uiTheme === 'dark';
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectEntry[]>(() => loadProjects());
  const [activeId, setActiveId] = useState<string>(() => loadProjects()[0]?.id ?? 'default-design');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [pos, setPos] = useState({ top: 52, left: 12 });

  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const activeProject = projects.find((p) => p.id === activeId) ?? projects[0] ?? null;

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  const updatePos = useCallback(() => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({
      top: Math.min(window.innerHeight - 160, rect.bottom + 6),
      left: Math.max(8, Math.min(window.innerWidth - 280, rect.left)),
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (!t) return;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
      setEditingId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setEditingId(null);
      }
    };
    window.addEventListener('resize', updatePos);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, updatePos]);

  const cardCls = isDark
    ? 'bg-[#2c2c2c] border-[#3e3e3e] text-[#f5f5f5] shadow-[0_12px_36px_rgba(0,0,0,0.55)]'
    : 'bg-[#ffffff] border-[#e6e6e6] text-[#1e1e1e] shadow-[0_8px_28px_rgba(0,0,0,0.14)]';
  const mutedCls = isDark ? 'text-[#a3a3a3]' : 'text-[#6e6e6e]';
  const hoverCls = isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]';
  const badgeCls = isDark
    ? 'w-6 h-6 rounded-[6px] bg-[#0d99ff]/18 text-[#7cc4fa] flex items-center justify-center shrink-0'
    : 'w-6 h-6 rounded-[6px] bg-[#e5f4ff] text-[#007be5] flex items-center justify-center shrink-0';

  const handleNew = () => {
    const entry = createProjectEntry(`设计项目 ${projects.length + 1}`, 'design');
    setProjects((prev) => [entry, ...prev]);
    setActiveId(entry.id);
    setOpen(false);
    onNewProject(entry.name);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        onPointerDown={(e) => e.stopPropagation()}
        title="项目管理"
        className={`flex items-center gap-1.5 min-w-0 px-1.5 py-1 rounded-[8px] transition ${hoverCls}`}
      >
        <span className={badgeCls}>
          <FolderKanban className="w-3.5 h-3.5" />
        </span>
        <span className="text-xs font-semibold truncate max-w-[116px]">
          {activeProject?.name ?? '项目管理'}
        </span>
        <ChevronDown className="w-3 h-3 opacity-65 shrink-0" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: pos.top, left: pos.left }}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className={`fixed z-[95] w-68 rounded-[12px] border p-2 space-y-2 text-[11px] ${cardCls}`}
          >
            <div className="flex items-center justify-between px-1">
              <span className="font-semibold text-xs">项目管理</span>
              <span className={`text-[10px] ${mutedCls}`}>{projects.length} 个项目</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleNew}
                className={`py-1.5 px-2 rounded-[8px] border flex items-center justify-center gap-1.5 font-medium transition ${
                  isDark
                    ? 'border-[#444444] bg-[#383838] hover:border-[#0d99ff]'
                    : 'border-[#e6e6e6] bg-[#f5f5f5] hover:border-[#0d99ff]'
                }`}
              >
                <FilePlus2 className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>新建项目</span>
              </button>
              <label
                className={`py-1.5 px-2 rounded-[8px] border flex items-center justify-center gap-1.5 font-medium cursor-pointer transition ${
                  isDark
                    ? 'border-[#444444] bg-[#383838] hover:border-[#0d99ff]'
                    : 'border-[#e6e6e6] bg-[#f5f5f5] hover:border-[#0d99ff]'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#0d99ff]" />
                <span>导入文件</span>
                <input
                  type="file"
                  accept="image/*,.svg"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = e.target.files ? Array.from(e.target.files) : [];
                    if (files.length > 0) onImportFiles(files);
                    setOpen(false);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>

            <div
              className={`border-t pt-1.5 max-h-52 overflow-y-auto space-y-0.5 ${
                isDark ? 'border-[#3c3c3c]' : 'border-[#ebebeb]'
              }`}
            >
              {projects.map((proj) => {
                const isActive = proj.id === activeId;
                return (
                  <div
                    key={proj.id}
                    onClick={() => {
                      setActiveId(proj.id);
                      setProjects((prev) =>
                        prev.map((p) => (p.id === proj.id ? { ...p, updatedAt: Date.now() } : p))
                      );
                      setOpen(false);
                    }}
                    className={`group flex items-center gap-2 px-2 py-1.5 rounded-[8px] cursor-pointer transition ${
                      isActive
                        ? isDark
                          ? 'bg-[#1f3952] text-[#f5f5f5]'
                          : 'bg-[#e5f4ff] text-[#1e1e1e]'
                        : hoverCls
                    }`}
                  >
                    <span className={badgeCls}>
                      <Layers className="w-3.5 h-3.5" />
                    </span>
                    <div className="flex-1 min-w-0">
                      {editingId === proj.id ? (
                        <input
                          autoFocus
                          value={draftName}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={() => {
                            setProjects((prev) => renameProjectInList(prev, proj.id, draftName));
                            setEditingId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              setProjects((prev) => renameProjectInList(prev, proj.id, draftName));
                              setEditingId(null);
                            } else if (e.key === 'Escape') {
                              setEditingId(null);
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
                          setEditingId(proj.id);
                          setDraftName(proj.name);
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
                              if (activeId === proj.id && next[0]) setActiveId(next[0].id);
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
          </div>,
          document.body
        )}
    </>
  );
};
