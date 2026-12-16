import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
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
import { sortNodesByLayerOrder, type LayerOrderMove } from '../utils/canvasLayers';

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
  onSelect: (id: string) => void;
  onReorder: (id: string, move: LayerOrderMove) => void;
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
  onSelect,
  onReorder,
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

  const sorted = sortNodesByLayerOrder(nodes);

  const cardCls = isDark
    ? 'bg-[#1b1d2b]/96 border-[#31354e] text-[#eef0ff] shadow-[0_14px_38px_-12px_rgba(0,0,0,0.65)]'
    : 'bg-[#ffffff]/96 border-[#e2e3ec] text-[#202132] shadow-[0_14px_38px_-14px_rgba(24,24,42,0.2)]';
  const dividerCls = isDark ? 'border-[#2b2f45]' : 'border-[#e6e7f0]';
  const mutedCls = isDark ? 'text-[#9aa0bc]' : 'text-[#676b82]';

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
      return <Frame className="w-3.5 h-3.5 text-[#6c65f2] shrink-0" />;
    }
    if (node.type === 'textNode') {
      return <Type className="w-3.5 h-3.5 text-[#6c65f2] shrink-0" />;
    }
    if (node.type === 'vectorNode') {
      const v = node.data as CanvasVectorNodeData;
      if (v.shape === 'ellipse') return <Circle className="w-3.5 h-3.5 text-[#6c65f2] shrink-0" />;
      if (v.shape === 'freehand') return <PenTool className="w-3.5 h-3.5 text-[#6c65f2] shrink-0" />;
      if (v.shape === 'arrow') return <MoveUpRight className="w-3.5 h-3.5 text-[#6c65f2] shrink-0" />;
      if (v.shape === 'line') return <Minus className="w-3.5 h-3.5 text-[#6c65f2] shrink-0" />;
      return <Square className="w-3.5 h-3.5 text-[#6c65f2] shrink-0" />;
    }
    return <ImageIcon className="w-3.5 h-3.5 text-[#6c65f2] shrink-0" />;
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
      className={`nodrag nopan w-[244px] h-full flex flex-col backdrop-blur-md border rounded-2xl overflow-hidden ${cardCls}`}
    >
      {/* Brand Header */}
      <div className={`px-3 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${dividerCls}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#7772ff] to-[#564be0] text-white flex items-center justify-center shrink-0">
            <Boxes className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <span className="text-xs font-semibold tracking-tight block truncate">Pixel Studio</span>
            <span className={`text-[10px] block truncate ${mutedCls}`}>Figma 无限画布</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="收起左侧图层栏 (Ctrl+\)"
          className={`p-1 rounded-lg transition ${isDark ? 'hover:bg-[#2a2e45] text-[#9aa0bc]' : 'hover:bg-[#eeedff] text-[#676b82]'}`}
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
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
              isDark ? 'border-[#383d58] hover:bg-[#2a2e45]' : 'border-[#e2e3ec] hover:bg-[#eeedff]'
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
              isDark ? 'border-[#383d58] hover:bg-[#2a2e45]' : 'border-[#e2e3ec] hover:bg-[#eeedff]'
            }`}
          >
            <Plus className="w-2.5 h-2.5" />
            文字
          </button>
          <label
            title="上传图片"
            className={`px-1.5 py-0.5 rounded text-[10px] border flex items-center gap-0.5 cursor-pointer ${
              isDark ? 'border-[#383d58] hover:bg-[#2a2e45]' : 'border-[#e2e3ec] hover:bg-[#eeedff]'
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
          sorted.map((node, index) => {
            const meta = getLayerMeta(node);
            return (
              <div
                key={node.id}
                onClick={() => onSelect(node.id)}
                className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-xl cursor-pointer border text-xs transition ${
                  node.hidden ? 'opacity-45 ' : ''
                }${
                  node.selected
                    ? isDark
                      ? 'bg-[#2b2954] border-[#5f56da]'
                      : 'bg-[#eeedff] border-[#cbc6ff]'
                    : isDark
                      ? 'bg-transparent border-transparent hover:bg-[#222536]'
                      : 'bg-transparent border-transparent hover:bg-[#f7f7fc]'
                }`}
              >
                <div className="w-6 h-6 flex items-center justify-center shrink-0">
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
                      className="w-full px-1 py-0.5 rounded bg-white text-[#202132] border border-[#5f56da] text-[11px] outline-none"
                    />
                  ) : (
                    <>
                      <p
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingId(node.id);
                          setTitleDraft(meta.title);
                        }}
                        title="双击重命名"
                        className="font-medium truncate text-[11px]"
                      >
                        {meta.title}
                      </p>
                      <p className={`text-[9.5px] truncate ${mutedCls}`}>{meta.subtitle}</p>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100">
                  <button
                    type="button"
                    disabled={index === 0}
                    title="上移图层"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReorder(node.id, 'up');
                    }}
                    className={`p-0.5 disabled:opacity-25 ${mutedCls} hover:text-[#6c65f2]`}
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={index === sorted.length - 1}
                    title="下移图层"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReorder(node.id, 'down');
                    }}
                    className={`p-0.5 disabled:opacity-25 ${mutedCls} hover:text-[#6c65f2]`}
                  >
                    <ArrowDown className="w-3 h-3" />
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

      {/* Footer */}
      <div className={`px-3 py-2 border-t text-[10px] flex items-center justify-between shrink-0 ${dividerCls} ${mutedCls}`}>
        <span className="flex items-center gap-1.5">
          <i className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
          本地处理 · Ctrl+\ 隐藏面板
        </span>
      </div>
    </aside>
  );
};
