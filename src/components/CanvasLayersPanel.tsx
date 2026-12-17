import React, { useState } from 'react';
import {
  Boxes,
  Circle,
  Eye,
  EyeOff,
  Frame,
  Image as ImageIcon,
  Lock,
  Minus,
  MoveUpRight,
  PanelLeftClose,
  PenTool,
  Plus,
  Square,
  Trash2,
  Type,
  Unlock,
  Upload,
} from 'lucide-react';
import type {
  CanvasArtboardNodeData,
  CanvasImageNodeData,
  CanvasTextNodeData,
  CanvasVectorNodeData,
} from '../types/canvas';
import type { CanvasUiTheme } from '../utils/canvasTheme';
import { sortNodesByLayerOrder } from '../utils/canvasLayers';

export interface LayerItemInput {
  id: string;
  type?: string;
  selected?: boolean;
  hidden?: boolean;
  zIndex?: number;
  data: Record<string, unknown>;
}

export interface CanvasLayersPanelProps {
  nodes: LayerItemInput[];
  uiTheme: CanvasUiTheme;
  projectMenu?: React.ReactNode;
  settingsMenu?: React.ReactNode;
  onSelect: (id: string,mode:'select'|'toggle'|'focus',range?:string[]) => void;
  onDropReorder: (sourceId: string, targetId: string, position: 'before' | 'after') => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onAddArtboard: () => void;
  onAddText: () => void;
  onUploadFiles: (files: File[]) => void;
  onClose: () => void;
}

export const CanvasLayersPanel: React.FC<CanvasLayersPanelProps> = ({
  nodes,
  uiTheme,
  projectMenu,
  settingsMenu,
  onSelect,
  onDropReorder,
  onToggleVisibility,
  onToggleLock,
  onRename,
  onDelete,
  onAddArtboard,
  onAddText,
  onUploadFiles,
  onClose,
}) => {
  const isDark = uiTheme === 'dark';
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [dragSourceId, setDragSourceId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    targetId: string;
    position: 'before' | 'after';
  } | null>(null);

  const anchor=React.useRef<string|null>(null);
  const sorted = sortNodesByLayerOrder(nodes);

  const cardCls = isDark
    ? 'bg-[#2c2c2c]/98 border-[#3e3e3e] text-[#f5f5f5] shadow-[0_6px_24px_rgba(0,0,0,0.48),0_0_0_0.5px_rgba(255,255,255,0.08)]'
    : 'bg-[#ffffff]/98 border-[#e6e6e6] text-[#1e1e1e] shadow-[0_2px_12px_rgba(0,0,0,0.08),0_0_0_0.5px_rgba(0,0,0,0.06)]';
  const dividerCls = isDark ? 'border-[#3c3c3c]' : 'border-[#ebebeb]';
  const mutedCls = isDark ? 'text-[#a3a3a3]' : 'text-[#6e6e6e]';

  const renderThumb = (node: LayerItemInput) => {
    if (node.type === 'imageNode') {
      const d = node.data as CanvasImageNodeData;
      return (
        <img
          src={d.url}
          alt={d.title}
          className="w-6 h-6 rounded object-contain shrink-0"
        />
      );
    }
    if (node.type === 'artboardNode') {
      return <Frame className="w-3.5 h-3.5 text-[#0d99ff] shrink-0" />;
    }
    if (node.type === 'textNode') {
      return <Type className="w-3.5 h-3.5 text-[#0d99ff] shrink-0" />;
    }
    if (node.type === 'vectorNode') {
      const v = node.data as CanvasVectorNodeData;
      if (v.shape === 'ellipse') return <Circle className="w-3.5 h-3.5 text-[#0d99ff] shrink-0" />;
      if (v.shape === 'freehand') return <PenTool className="w-3.5 h-3.5 text-[#0d99ff] shrink-0" />;
      if (v.shape === 'arrow') return <MoveUpRight className="w-3.5 h-3.5 text-[#0d99ff] shrink-0" />;
      if (v.shape === 'line') return <Minus className="w-3.5 h-3.5 text-[#0d99ff] shrink-0" />;
      return <Square className="w-3.5 h-3.5 text-[#0d99ff] shrink-0" />;
    }
    return <ImageIcon className="w-3.5 h-3.5 text-[#0d99ff] shrink-0" />;
  };

  const getLayerMeta = (node: LayerItemInput): { title: string; subtitle: string; locked: boolean } => {
    if (node.type === 'imageNode') {
      const d = node.data as CanvasImageNodeData;
      return { title: d.title, subtitle: `${d.sourceTag} · ${d.naturalWidth}×${d.naturalHeight}`, locked: Boolean(d.locked) };
    }
    if (node.type === 'artboardNode') {
      const d = node.data as CanvasArtboardNodeData;
      return { title: d.title, subtitle: '画板 Frame', locked: Boolean(d.locked) };
    }
    if (node.type === 'textNode') {
      const d = node.data as CanvasTextNodeData;
      return { title: d.title || '文字', subtitle: `${d.fontSize}px 文字`, locked: Boolean(d.locked) };
    }
    const d = node.data as CanvasVectorNodeData;
    return { title: d.title || '矢量图形', subtitle: d.shape ?? '矢量', locked: Boolean(d.locked) };
  };

  return (
    <aside
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={`nodrag nopan w-[244px] h-full flex flex-col backdrop-blur-md border rounded-[14px] overflow-hidden ${cardCls}`}
    >
      {/* Top-Left Project Header */}
      <div className={`px-2 py-2 border-b flex items-center justify-between gap-1 shrink-0 ${dividerCls}`}>
        <div className="flex items-center gap-1 min-w-0">
          {projectMenu ?? (
            <div className="flex items-center gap-2 min-w-0 px-1">
              <span
                className={`w-6 h-6 rounded-[6px] flex items-center justify-center shrink-0 ${
                  isDark ? 'bg-[#383838] text-white' : 'bg-[#1e1e1e] text-white'
                }`}
              >
                <Boxes className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-semibold tracking-tight block truncate">项目管理</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {settingsMenu}
          <button
            type="button"
            onClick={onClose}
            title="收起左侧图层栏 (Ctrl+\)"
            className={`p-1 rounded-lg transition ${isDark ? 'hover:bg-[#383838] text-[#a3a3a3]' : 'hover:bg-[#f0f0f0] text-[#6e6e6e]'}`}
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Layers Subheader + Quick Create */}
      <div className={`px-3 py-2 border-b flex items-center justify-between gap-1 shrink-0 ${dividerCls}`}>
        <span className="text-[11px] font-semibold">图层 ({nodes.length})</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onAddArtboard}
            title="新建画板"
            className={`px-1.5 py-0.5 rounded text-[10px] border flex items-center gap-0.5 ${
              isDark ? 'border-[#4a4a4a] hover:bg-[#383838]' : 'border-[#e6e6e6] hover:bg-[#f0f0f0]'
            }`}
          >
            <Plus className="w-2.5 h-2.5" />
            画板
          </button>
          <button
            type="button"
            onClick={onAddText}
            title="新建文字"
            className={`px-1.5 py-0.5 rounded text-[10px] border flex items-center gap-0.5 ${
              isDark ? 'border-[#4a4a4a] hover:bg-[#383838]' : 'border-[#e6e6e6] hover:bg-[#f0f0f0]'
            }`}
          >
            <Plus className="w-2.5 h-2.5" />
            文字
          </button>
          <label
            title="上传图片"
            className={`px-1.5 py-0.5 rounded text-[10px] border flex items-center gap-0.5 cursor-pointer ${
              isDark ? 'border-[#4a4a4a] hover:bg-[#383838]' : 'border-[#e6e6e6] hover:bg-[#f0f0f0]'
            }`}
          >
            <Upload className="w-2.5 h-2.5" />
            图
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) onUploadFiles(Array.from(e.target.files));
                e.currentTarget.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {/* Scrollable Layer List */}
      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1">
        {sorted.length === 0 ? (
          <div className={`p-4 text-[11px] text-center leading-relaxed ${mutedCls}`}>
            画布暂无图层
            <br />
            使用下方工具栏画图或拖入图片
          </div>
        ) : (
          sorted.map((node) => {
            const meta = getLayerMeta(node);
            const showBeforeLine =
              dropIndicator?.targetId === node.id && dropIndicator.position === 'before';
            const showAfterLine =
              dropIndicator?.targetId === node.id && dropIndicator.position === 'after';
            const isDragging = dragSourceId === node.id;
            return (
              <div
                key={node.id}
                draggable={editingId !== node.id}
                onDragStart={(e) => {
                  setDragSourceId(node.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', node.id);
                }}
                onDragOver={(e) => {
                  if (!dragSourceId || dragSourceId === node.id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  setDropIndicator((prev) =>
                    prev?.targetId === node.id && prev.position === position
                      ? prev
                      : { targetId: node.id, position }
                  );
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const srcId = dragSourceId || e.dataTransfer.getData('text/plain');
                  if (srcId && srcId !== node.id && dropIndicator) {
                    onDropReorder(srcId, node.id, dropIndicator.position);
                  }
                  setDragSourceId(null);
                  setDropIndicator(null);
                }}
                onDragEnd={() => {
                  setDragSourceId(null);
                  setDropIndicator(null);
                }}
                onClick={e=>{
                    const from=sorted.findIndex(n=>n.id===anchor.current),to=sorted.indexOf(node);
                    if(e.shiftKey&&from>=0){
                      onSelect(node.id,'select',sorted.slice(Math.min(from,to),Math.max(from,to)+1).map(n=>n.id));
                    }else{
                      anchor.current=node.id;
                      onSelect(node.id,e.ctrlKey||e.metaKey?'toggle':'select');
                    }
                  }}
                  onDoubleClick={e=>{if(!(e.target as HTMLElement).closest('button,input'))onSelect(node.id,'focus')}}
                  title="Shift 连选 · Ctrl / ⌘ 多选 · 双击定位"
                className={`relative group flex items-center gap-1.5 h-8 px-2 rounded-lg cursor-grab active:cursor-grabbing border text-xs transition ${
                  node.hidden ? 'opacity-45 ' : ''
                }${isDragging ? 'opacity-40 ' : ''}${
                  node.selected
                    ? isDark
                      ? 'bg-[#1f3952] border-[#0d99ff]/60 text-[#f5f5f5]'
                      : 'bg-[#e5f4ff] border-[#b3deff] text-[#1e1e1e]'
                    : isDark
                      ? 'bg-transparent border-transparent hover:bg-[#383838]'
                      : 'bg-transparent border-transparent hover:bg-[#f5f5f5]'
                }`}
              >
                {showBeforeLine && (
                  <div className="pointer-events-none absolute -top-[2px] left-1 right-1 h-[2px] bg-[#0d99ff] rounded-full z-10">
                    <span className="absolute -left-1 -top-[2px] w-1.5 h-1.5 rounded-full border-[1.5px] border-[#0d99ff] bg-white" />
                  </div>
                )}
                {showAfterLine && (
                  <div className="pointer-events-none absolute -bottom-[2px] left-1 right-1 h-[2px] bg-[#0d99ff] rounded-full z-10">
                    <span className="absolute -left-1 -top-[2px] w-1.5 h-1.5 rounded-full border-[1.5px] border-[#0d99ff] bg-white" />
                  </div>
                )}

                <div className="w-5 h-5 flex items-center justify-center shrink-0">
                  {renderThumb(node)}
                </div>

                <div className="flex-1 min-w-0">
                  {editingId === node.id ? (
                    <input
                      autoFocus
                      value={titleDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onBlur={() => {
                        setEditingId(null);
                        if (titleDraft.trim()) onRename(node.id, titleDraft.trim());
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          setEditingId(null);
                          if (titleDraft.trim()) onRename(node.id, titleDraft.trim());
                        } else if (e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      className="w-full px-1 py-0.5 rounded bg-white text-[#1e1e1e] border border-[#0d99ff] text-[11px] outline-none"
                    />
                  ) : (
                    <p
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingId(node.id);
                        setTitleDraft(meta.title);
                      }}
                      title="双击重命名，拖拽调整顺序"
                      className="font-medium truncate text-[11px]"
                    >
                      {meta.title}
                    </p>
                  )}
                </div>

                <div
                  className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                    meta.locked || node.hidden
                      ? 'opacity-90'
                      : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <button
                    type="button"
                    title={meta.locked ? '解锁' : '锁定'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleLock(node.id);
                    }}
                    className={`p-0.5 ${mutedCls}`}
                  >
                    {meta.locked ? <Lock className="w-3 h-3 text-amber-500" /> : <Unlock className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    title={node.hidden ? '显示' : '隐藏'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleVisibility(node.id);
                    }}
                    className={`p-0.5 ${mutedCls}`}
                  >
                    {node.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    title="删除"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(node.id);
                    }}
                    className={`p-0.5 hover:text-rose-500 ${mutedCls}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
