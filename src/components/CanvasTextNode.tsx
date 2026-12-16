import React, { memo, useState } from 'react';
import {
  NodeResizer,
  NodeToolbar,
  Position,
  useNodesStore,
  type NodeProps,
} from '@xyflow/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  Copy,
  Lock,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { CanvasTextNodeData, CommonLayerActionKind } from '../types/canvas';

const TEXT_COLORS = ['#202132', '#ffffff', '#5f56da', '#ec4899', '#10b981', '#f59e0b'];

export const CanvasTextNode: React.FC<NodeProps> = memo(({ id, data, selected }) => {
  const txt = data as CanvasTextNodeData;
  const isDark = txt.uiTheme === 'dark';
  const selectedCount = useNodesStore((s) => s.nodes.filter((n) => n.selected).length);
  const showToolbar = Boolean(selected && selectedCount === 1);

  const [editing, setEditing] = useState(false);

  const trigger = (action: CommonLayerActionKind) => {
    txt.onAction?.(id, action);
  };

  const toolbarBg = isDark
    ? 'bg-[#1c1e2d]/96 border-[#343952] text-[#eceeff] shadow-[0_14px_38px_-10px_rgba(0,0,0,0.65)]'
    : 'bg-[#ffffff]/96 border-[#dcdde9] text-[#202132] shadow-[0_12px_34px_-10px_rgba(32,33,50,0.28)]';

  const pillCls = (isActive: boolean) =>
    isActive
      ? 'px-2 py-1 rounded-lg bg-[#635bdf] text-white font-semibold transition'
      : isDark
        ? 'px-2 py-1 rounded-lg hover:bg-[#2a2e45] text-[#e2e4fb] transition'
        : 'px-2 py-1 rounded-lg hover:bg-[#eeedff] hover:text-[#554cca] transition';

  return (
    <div className="relative w-full h-full group select-none">
      <NodeResizer
        isVisible={Boolean(selected && !txt.locked && !editing)}
        minWidth={80}
        minHeight={36}
        lineClassName="!border-[#5f56da]"
        handleClassName="!w-2.5 !h-2.5 !bg-white !border-2 !border-[#5f56da] !rounded-sm"
      />

      <NodeToolbar
        isVisible={showToolbar && !editing}
        position={Position.Top}
        offset={12}
        className="nodrag nopan"
      >
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`flex flex-wrap items-center gap-1 px-2.5 py-1.5 rounded-xl backdrop-blur border text-[11px] ${toolbarBg}`}
        >
          {[16, 24, 36, 56].map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => txt.onChange?.(id, { fontSize: sz })}
              className={pillCls(txt.fontSize === sz)}
            >
              {sz}
            </button>
          ))}

          <button
            type="button"
            onClick={() =>
              txt.onChange?.(id, { fontWeight: txt.fontWeight === 'bold' ? 'normal' : 'bold' })
            }
            className={pillCls(txt.fontWeight === 'bold')}
            title="加粗"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => txt.onChange?.(id, { align: 'left' })}
            className={pillCls(txt.align === 'left')}
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => txt.onChange?.(id, { align: 'center' })}
            className={pillCls(txt.align === 'center')}
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => txt.onChange?.(id, { align: 'right' })}
            className={pillCls(txt.align === 'right')}
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>

          <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />

          {TEXT_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => txt.onChange?.(id, { color: hex })}
              className={`w-4 h-4 rounded-full border border-black/20 ${
                txt.color === hex ? 'ring-2 ring-[#5f56da]' : ''
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
          <input
            type="color"
            aria-label="自定义文字颜色"
            value={txt.color}
            onChange={(e) => txt.onChange?.(id, { color: e.target.value })}
            className="w-5 h-5 rounded border border-black/15 cursor-pointer p-0 bg-transparent"
          />

          <button
            type="button"
            onClick={() =>
              txt.onChange?.(id, {
                backgroundColor:
                  txt.backgroundColor === 'transparent'
                    ? '#ffffff'
                    : txt.backgroundColor === '#ffffff'
                      ? '#1c1e2d'
                      : 'transparent',
              })
            }
            className={pillCls(txt.backgroundColor !== 'transparent')}
            title="切换文字底色"
          >
            底色
          </button>

          <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#343952]' : 'bg-[#e2e3ec]'}`} />

          <button type="button" title="置顶" onClick={() => trigger('bring-front')} className={pillCls(false)}>
            <ArrowUpToLine className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="置底" onClick={() => trigger('send-back')} className={pillCls(false)}>
            <ArrowDownToLine className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="复制" onClick={() => trigger('duplicate')} className={pillCls(false)}>
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button type="button" title={txt.locked ? '解锁' : '锁定'} onClick={() => trigger('toggle-lock')} className={pillCls(false)}>
            {txt.locked ? <Lock className="w-3.5 h-3.5 text-amber-500" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
          <button type="button" title="删除" onClick={() => trigger('delete')} className="p-1 rounded-lg hover:bg-rose-500/15 hover:text-rose-500">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </NodeToolbar>

      <div
        onDoubleClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
        title="双击直接编辑文字"
        style={{
          backgroundColor: txt.backgroundColor === 'transparent' ? 'transparent' : txt.backgroundColor,
          color: txt.color,
          fontSize: `${txt.fontSize}px`,
          fontWeight: txt.fontWeight,
          textAlign: txt.align,
        }}
        className={`w-full h-full rounded-lg p-2 leading-snug break-words whitespace-pre-wrap ${
          selected ? 'ring-1 ring-[#5f56da]' : 'group-hover:ring-1 group-hover:ring-[#9e98f6]/60'
        }`}
      >
        {editing ? (
          <textarea
            autoFocus
            value={txt.text}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => txt.onChange?.(id, { text: e.target.value, title: e.target.value.slice(0, 14) || '文字' })}
            onBlur={() => setEditing(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
                setEditing(false);
              }
            }}
            style={{
              fontSize: `${txt.fontSize}px`,
              fontWeight: txt.fontWeight,
              color: txt.color,
              textAlign: txt.align,
            }}
            className="nodrag nopan w-full h-full bg-transparent outline-none resize-none leading-snug"
          />
        ) : (
          txt.text || '双击输入文字'
        )}
      </div>
    </div>
  );
});

CanvasTextNode.displayName = 'CanvasTextNode';
