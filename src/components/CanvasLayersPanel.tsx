import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Circle,
  Eye,
  EyeOff,
  Frame,
  Image as ImageIcon,
  Lock,
  PenTool,
  Square,
  Trash2,
  Type,
  Unlock,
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
  onClose,
}) => {
  const isDark = uiTheme === 'dark';
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');

  const sorted = sortNodesByLayerOrder(nodes);

  const cardCls = isDark
    ? 'bg-[#1b1d2b]/96 border-[#31354e] text-[#eef0ff] shadow-[0_14px_38px_-12px_rgba(0,0,0,0.65)]'
    : 'bg-[#ffffff]/96 border-[#e2e3ec] text-[#202132] shadow-[0_14px_38px_-14px_rgba(24,24,42,0.25)]';
  const mutedCls = isDark ? 'text-[#9aa0bc]' : 'text-[#676b82]';

  const renderThumb = (node: LayerItemInput) => {
    if (node.type === 'imageNode') {
      const d = node.data as CanvasImageNodeData;
      return (
        <img
          src={d.url}
          alt={d.title}
          className="w-7 h-7 rounded object-contain shrink-0"
        />
      );
    }
    if (node.type === 'artboardNode') {
      return <Frame className="w-4 h-4 text-[#6c65f2] shrink-0" />;
    }
    if (node.type === 'textNode') {
      return <Type className="w-4 h-4 text-[#6c65f2] shrink-0" />;
    }
    if (node.type === 'vectorNode') {
      const v = node.data as CanvasVectorNodeData;
      if (v.shape === 'ellipse') return <Circle className="w-4 h-4 text-[#6c65f2] shrink-0" />;
      if (v.shape === 'freehand') return <PenTool className="w-4 h-4 text-[#6c65f2] shrink-0" />;
      return <Square className="w-4 h-4 text-[#6c65f2] shrink-0" />;
    }
    return <ImageIcon className="w-4 h-4 text-[#6c65f2] shrink-0" />;
  };

  const getLayerMeta = (node: LayerItemInput): { title: string; subtitle: string; locked: boolean } => {
    if (node.type === 'imageNode') {
      const d = node.data as CanvasImageNodeData;
      return { title: d.title, subtitle: `${d.sourceTag} · ${d.naturalWidth}×${d.naturalHeight}`, locked: Boolean(d.locked) };
    }
    if (node.type === 'artboardNode') {
      const d = node.data as CanvasArtboardNodeData;
      return { title: d.title, subtitle: '画板容器', locked: Boolean(d.locked) };
    }
    if (node.type === 'textNode') {
      const d = node.data as CanvasTextNodeData;
      return { title: d.title || '文字', subtitle: `${d.fontSize}px 文字`, locked: Boolean(d.locked) };
    }
    const d = node.data as CanvasVectorNodeData;
    return { title: d.title || '矢量图形', subtitle: d.shape ?? '矢量', locked: Boolean(d.locked) };
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={`nodrag nopan w-72 max-h-[68vh] flex flex-col backdrop-blur border rounded-2xl overflow-hidden ${cardCls}`}
    >
      <div
        className={`px-3.5 py-2.5 border-b flex items-center justify-between text-xs font-semibold ${
          isDark ? 'border-[#31354e]' : 'border-[#e2e3ec]'
        }`}
      >
        <span>图层 ({nodes.length})</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onAddArtboard}
            title="新建画板"
            className={`px-2 py-0.5 rounded-md text-[10px] border ${
              isDark ? 'border-[#383d58] hover:bg-[#2a2e45]' : 'border-[#e2e3ec] hover:bg-[#eeedff]'
            }`}
          >
            + 画板
          </button>
          <button
            type="button"
            onClick={onAddText}
            title="新建文字图层"
            className={`px-2 py-0.5 rounded-md text-[10px] border ${
              isDark ? 'border-[#383d58] hover:bg-[#2a2e45]' : 'border-[#e2e3ec] hover:bg-[#eeedff]'
            }`}
          >
            + 文字
          </button>
          <button type="button" onClick={onClose} className={`text-[11px] ml-1 ${mutedCls}`}>
            收起
          </button>
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className={`p-5 text-[11px] text-center ${mutedCls}`}>
          暂无图层，可上传图片、新建画板或用左侧工具画图
        </p>
      ) : (
        <div className="p-2 space-y-1 overflow-y-auto">
          {sorted.map((node, index) => {
            const meta = getLayerMeta(node);
            return (
              <div
                key={node.id}
                onClick={() => onSelect(node.id)}
                className={`group flex items-center gap-2 px-2 py-1.5 rounded-xl cursor-pointer border text-xs transition ${
                  node.hidden ? 'opacity-45 ' : ''
                }${
                  node.selected
                    ? isDark
                      ? 'bg-[#2b2954] border-[#5f56da]'
                      : 'bg-[#eeedff] border-[#cbc6ff]'
                    : isDark
                      ? 'bg-[#222536] border-transparent hover:border-[#3c4160]'
                      : 'bg-[#fafafe] border-transparent hover:border-[#e2e3ec]'
                }`}
              >
                <div className="w-7 h-7 flex items-center justify-center shrink-0">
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
                      <p className={`text-[10px] truncate ${mutedCls}`}>{meta.subtitle}</p>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={index === 0}
                    title="上移图层"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReorder(node.id, 'up');
                    }}
                    className={`p-1 disabled:opacity-25 ${mutedCls} hover:text-[#6c65f2]`}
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
                    className={`p-1 disabled:opacity-25 ${mutedCls} hover:text-[#6c65f2]`}
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title={node.hidden ? '显示图层' : '隐藏图层'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleVisibility(node.id);
                    }}
                    className={`p-1 ${mutedCls}`}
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
                    className={`p-1 ${mutedCls}`}
                  >
                    {meta.locked ? <Lock className="w-3 h-3 text-amber-500" /> : <Unlock className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    title="删除图层"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(node.id);
                    }}
                    className={`p-1 hover:text-rose-500 ${mutedCls}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
