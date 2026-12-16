import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  FileDown,
  GitBranch,
  Grid2x2,
  Hand,
  ImagePlus,
  Layers,
  LayoutGrid,
  Lock,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer,
  Palette,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { CanvasImageNode } from './CanvasImageNode';
import { StudioModal } from './StudioModal';
import { AiGenerateModal } from './AiGenerateModal';
import { AiSettingsModal } from './AiSettingsModal';
import { requestedDevice } from '../mockup/devices';
import {
  loadAiProviderConfig,
  type AiGenerationMode,
  type AiImageGenerateResult,
  type AiImageProviderConfig,
} from '../services/aiImageGenerator';
import type {
  CanvasActionKind,
  CanvasApplyPayload,
  CanvasImageNodeData,
  CanvasInteractionMode,
  CanvasSourceTag,
} from '../types/canvas';
import {
  computeAutoGridLayout,
  computeDerivedNodePosition,
  computeDisplaySize,
} from '../utils/canvasLayout';

const MattingStudio = lazy(() =>
  import('./MattingStudio').then((m) => ({ default: m.MattingStudio }))
);
const MockupStudio = lazy(() =>
  import('./MockupStudio').then((m) => ({ default: m.MockupStudio }))
);
const CompressAndConvert = lazy(() =>
  import('./CompressAndConvert').then((m) => ({ default: m.CompressAndConvert }))
);
const RestoreStudio = lazy(() =>
  import('./RestoreStudio').then((m) => ({ default: m.RestoreStudio }))
);
const QuickToolkit = lazy(() =>
  import('./QuickToolkit').then((m) => ({ default: m.QuickToolkit }))
);
const PsEditorStudio = lazy(() =>
  import('./PsEditorStudio').then((m) => ({ default: m.PsEditorStudio }))
);

type CanvasNode = Node<CanvasImageNodeData, 'imageNode'>;

type ActiveOverlay =
  | { kind: 'matting'; nodeId: string | null; file: File | null; token: number }
  | { kind: 'restore'; nodeId: string | null; file: File | null; token: number }
  | { kind: 'mockup'; nodeId: string | null; file: File | null; token: number }
  | { kind: 'compress'; nodeId: string | null; files: File[]; token: number }
  | { kind: 'quick'; nodeId: string | null; file: File | null; token: number }
  | { kind: 'collage'; nodeIds: string[]; files: File[]; token: number }
  | {
      kind: 'ai';
      mode: AiGenerationMode;
      nodeId: string | null;
      refFile: File | null;
      refUrl: string;
      refTitle: string;
    }
  | { kind: 'ai-settings' }
  | { kind: 'ps'; nodeId: string | null; nodeIds: string[]; files: File[]; token: number }
  | null;

const nodeTypes: NodeTypes = {
  imageNode: CanvasImageNode,
};

async function decodeImageDimensions(file: File): Promise<{ width: number; height: number; url: string }> {
  const url = URL.createObjectURL(file);
  try {
    const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
      img.onerror = () => reject(new Error(`无法解码图片：${file.name}`));
      img.src = url;
    });
    return { ...dims, url };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function createSampleImageFiles(): Promise<File[]> {
  const makeCard = (
    filename: string,
    colors: [string, string],
    title: string,
    subtitle: string,
    w: number,
    h: number
  ) =>
    new Promise<File>((resolve, reject) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) return reject(new Error('Canvas unavailable'));
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, colors[0]);
      g.addColorStop(1, colors[1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.24, Math.min(w, h) * 0.22, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 54px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillText(title, 64, h - 130);
      ctx.font = '28px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillText(subtitle, 64, h - 76);

      c.toBlob((blob) => {
        if (!blob) return reject(new Error('Sample render failed'));
        resolve(new File([blob], filename, { type: 'image/png' }));
      }, 'image/png');
    });

  return Promise.all([
    makeCard('studio-hero.png', ['#635bdf', '#ec4899'], 'Pixel Studio', '无限画布 · 点击选中图片即可编辑', 960, 720),
    makeCard('product-card.png', ['#0ea5e9', '#6366f1'], 'AI + PS 引擎', '支持抠图 / 精修 / 3D 样机 / 生图', 760, 960),
  ]);
}

function initialOverlayFromUrl(): ActiveOverlay {
  if (requestedDevice()) {
    return { kind: 'mockup', nodeId: null, file: null, token: Date.now() };
  }
  const tool = new URLSearchParams(window.location.search).get('tool');
  if (tool === 'toolkit') {
    return { kind: 'ps', nodeId: null, nodeIds: [], files: [], token: Date.now() };
  }
  if (tool === 'restore') {
    return { kind: 'restore', nodeId: null, file: null, token: Date.now() };
  }
  return null;
}

const InfiniteCanvasWorkspace: React.FC = () => {
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const { screenToFlowPosition, fitView, zoomIn, zoomOut, setCenter, getZoom } = useReactFlow();

  const [interactionMode, setInteractionMode] = useState<CanvasInteractionMode>('select');
  const [showLayersDrawer, setShowLayersDrawer] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showEdges, setShowEdges] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);
  const [overlay, setOverlay] = useState<ActiveOverlay>(initialOverlayFromUrl);
  const [aiConfig, setAiConfig] = useState<AiImageProviderConfig>(() => loadAiProviderConfig());
  const [toast, setToast] = useState<string | null>(null);

  const nodesRef = useRef<CanvasNode[]>([]);
  nodesRef.current = nodes;
  const toastTimerRef = useRef<number | null>(null);
  const actionHandlerRef = useRef<(nodeId: string, action: CanvasActionKind) => void>(() => {});
  const createdUrlsRef = useRef<Set<string>>(new Set());

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    const urls = createdUrlsRef.current;
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);

  const addFilesToCanvas = useCallback(
    async (
      files: File[],
      options: {
        tag?: CanvasSourceTag;
        titlePrefix?: string;
        prompt?: string;
        model?: string;
        anchorPoint?: { x: number; y: number };
        sourceNodeId?: string | null;
        edgeLabel?: string;
      } = {}
    ) => {
      const imageFiles = files.filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) {
        notify('请选择图片文件');
        return;
      }

      const currentNodes = nodesRef.current;
      const existingPositions = currentNodes.map((n) => n.position);
      const sourceNode = options.sourceNodeId
        ? currentNodes.find((n) => n.id === options.sourceNodeId)
        : undefined;

      const baseCenter =
        options.anchorPoint ??
        screenToFlowPosition({
          x: window.innerWidth * 0.5,
          y: window.innerHeight * 0.5,
        });

      const newNodes: CanvasNode[] = [];
      const newEdges: Edge[] = [];
      const createdAtBase = Date.now();

      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        try {
          const { width, height, url } = await decodeImageDimensions(file);
          createdUrlsRef.current.add(url);
          const display = computeDisplaySize(width, height, 340, 130);

          let position: { x: number; y: number };
          if (sourceNode) {
            const sourceSize = {
              width: Number(sourceNode.style?.width ?? sourceNode.width ?? 320),
              height: Number(sourceNode.style?.height ?? sourceNode.height ?? 240),
            };
            position = computeDerivedNodePosition(
              sourceNode.position,
              sourceSize,
              existingPositions.concat(newNodes.map((n) => n.position))
            );
          } else {
            const col = i % 3;
            const row = Math.floor(i / 3);
            position = {
              x: Math.round(baseCenter.x - display.width / 2 + col * (display.width + 48)),
              y: Math.round(baseCenter.y - display.height / 2 + row * (display.height + 56)),
            };
          }

          const id = `img-${crypto.randomUUID().slice(0, 8)}`;
          const cleanName = file.name.replace(/\.[^.]+$/, '') || '未命名图片';
          const title = options.titlePrefix
            ? imageFiles.length > 1
              ? `${options.titlePrefix} #${i + 1}`
              : options.titlePrefix
            : cleanName;

          newNodes.push({
            id,
            type: 'imageNode',
            position,
            selected: i === 0 && newNodes.length === 0,
            style: { width: display.width, height: display.height },
            data: {
              title,
              file,
              url,
              naturalWidth: width,
              naturalHeight: height,
              sourceTag: options.tag ?? '上传',
              prompt: options.prompt,
              model: options.model,
              locked: false,
              createdAt: createdAtBase + i,
              onAction: (nodeId, action) => actionHandlerRef.current(nodeId, action),
            },
          });

          if (sourceNode) {
            newEdges.push({
              id: `edge-${sourceNode.id}-${id}`,
              source: sourceNode.id,
              target: id,
              label: options.edgeLabel ?? options.tag ?? '衍生',
              animated: true,
              style: { stroke: '#7b74ee', strokeWidth: 1.5, strokeDasharray: '5 4' },
              labelStyle: { fontSize: 10, fill: '#554cca', fontWeight: 600 },
              labelBgStyle: { fill: '#ffffff', fillOpacity: 0.9 },
              markerEnd: { type: MarkerType.ArrowClosed, color: '#7b74ee', width: 14, height: 14 },
            });
          }
        } catch (err) {
          notify(err instanceof Error ? err.message : '导入图片失败');
        }
      }

      if (newNodes.length === 0) return;

      const newIds = new Set(newNodes.map((n) => n.id));
      setNodes((prev) =>
        prev.map((n) => ({ ...n, selected: false })).concat(newNodes.map((n) => ({ ...n, selected: newIds.has(n.id) })))
      );
      if (newEdges.length > 0) {
        setEdges((prev) => prev.concat(newEdges));
      }
      if (currentNodes.length === 0) {
        window.setTimeout(() => {
          void fitView({ padding: 0.25, duration: 350 });
        }, 50);
      }
      notify(`已放入 ${newNodes.length} 张图片到画布`);
    },
    [notify, screenToFlowPosition, setEdges, setNodes, fitView]
  );

  const replaceNodeImage = useCallback(
    async (nodeId: string, payload: CanvasApplyPayload) => {
      try {
        const { width, height, url } = await decodeImageDimensions(payload.file);
        createdUrlsRef.current.add(url);
        const display = computeDisplaySize(width, height, 340, 130);

        setNodes((prev) =>
          prev.map((n) => {
            if (n.id !== nodeId) return n;
            return {
              ...n,
              style: { width: display.width, height: display.height },
              data: {
                ...n.data,
                file: payload.file,
                url,
                naturalWidth: width,
                naturalHeight: height,
                sourceTag: payload.tag,
                title: payload.title ?? n.data.title,
                prompt: payload.prompt ?? n.data.prompt,
                model: payload.model ?? n.data.model,
              },
            };
          })
        );
        notify(`已更新画布图片（${payload.tag}）`);
      } catch (err) {
        notify(err instanceof Error ? err.message : '更新图片失败');
      }
    },
    [notify, setNodes]
  );

  const deleteNodesByIds = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      setNodes((prev) => prev.filter((n) => !idSet.has(n.id)));
      setEdges((prev) => prev.filter((e) => !idSet.has(e.source) && !idSet.has(e.target)));
      notify(`已移除 ${ids.length} 个画布节点`);
    },
    [notify, setEdges, setNodes]
  );

  const handleNodeAction = useCallback(
    (nodeId: string, action: CanvasActionKind) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      if (!target) return;
      const now = Date.now();

      switch (action) {
        case 'matting':
          setOverlay({ kind: 'matting', nodeId, file: target.data.file, token: now });
          return;
        case 'ps':
          setOverlay({ kind: 'ps', nodeId, nodeIds: [nodeId], files: [target.data.file], token: now });
          return;
        case 'restore':
          setOverlay({ kind: 'restore', nodeId, file: target.data.file, token: now });
          return;
        case 'mockup':
          setOverlay({ kind: 'mockup', nodeId, file: target.data.file, token: now });
          return;
        case 'compress':
          setOverlay({ kind: 'compress', nodeId, files: [target.data.file], token: now });
          return;
        case 'quick':
          setOverlay({ kind: 'quick', nodeId, file: target.data.file, token: now });
          return;
        case 'ai-img2img':
          setOverlay({
            kind: 'ai',
            mode: 'img2img',
            nodeId,
            refFile: target.data.file,
            refUrl: target.data.url,
            refTitle: target.data.title,
          });
          return;
        case 'duplicate':
          void addFilesToCanvas([target.data.file], {
            tag: target.data.sourceTag,
            titlePrefix: `${target.data.title} 副本`,
            sourceNodeId: target.id,
            edgeLabel: '副本',
          });
          return;
        case 'download': {
          const a = document.createElement('a');
          a.href = target.data.url;
          a.download = target.data.file.name || `${target.data.title}.png`;
          a.click();
          return;
        }
        case 'toggle-lock':
          setNodes((prev) =>
            prev.map((n) =>
              n.id === nodeId
                ? {
                    ...n,
                    draggable: Boolean(n.data.locked),
                    data: { ...n.data, locked: !n.data.locked },
                  }
                : n
            )
          );
          return;
        case 'delete':
          deleteNodesByIds([nodeId]);
          return;
      }
    },
    [addFilesToCanvas, deleteNodesByIds, setNodes]
  );

  actionHandlerRef.current = handleNodeAction;

  const handleApplyFromTool = useCallback(
    async (sourceNodeId: string | null, payload: CanvasApplyPayload) => {
      if (payload.mode === 'replace' && sourceNodeId) {
        await replaceNodeImage(sourceNodeId, payload);
      } else {
        await addFilesToCanvas([payload.file], {
          tag: payload.tag,
          titlePrefix: payload.title ?? payload.tag,
          prompt: payload.prompt,
          model: payload.model,
          sourceNodeId,
          edgeLabel: payload.tag,
        });
      }
      setOverlay(null);
    },
    [addFilesToCanvas, replaceNodeImage]
  );

  const handleAiGenerated = useCallback(
    async (
      result: AiImageGenerateResult,
      meta: { mode: AiGenerationMode; prompt: string },
      sourceNodeId: string | null
    ) => {
      await addFilesToCanvas(
        result.items.map((item) => item.file),
        {
          tag: meta.mode === 'img2img' ? 'AI 图生图' : 'AI 生图',
          titlePrefix: meta.prompt.slice(0, 14) || 'AI 作品',
          prompt: meta.prompt,
          model: result.model,
          sourceNodeId,
          edgeLabel: meta.mode === 'img2img' ? 'AI 衍生' : undefined,
        }
      );
      setOverlay(null);
    },
    [addFilesToCanvas]
  );

  const handleArrangeGrid = useCallback(
    (onlySelected = false) => {
      const targets = onlySelected && selectedNodes.length > 1 ? selectedNodes : nodesRef.current;
      if (targets.length === 0) return;
      const layout = computeAutoGridLayout(
        targets.map((n) => ({
          id: n.id,
          position: n.position,
          width: Number(n.style?.width ?? n.width ?? 320),
          height: Number(n.style?.height ?? n.height ?? 240),
        }))
      );
      setNodes((prev) =>
        prev.map((n) => (layout[n.id] ? { ...n, position: layout[n.id] } : n))
      );
      window.setTimeout(() => void fitView({ padding: 0.2, duration: 350 }), 40);
    },
    [fitView, selectedNodes, setNodes]
  );

  // Global clipboard paste & Figma keyboard shortcuts when no overlay is open
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (overlay) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void addFilesToCanvas(files, { tag: '上传' });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (overlay) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      const key = e.key.toLowerCase();
      if (key === 'v' && !e.metaKey && !e.ctrlKey) {
        setInteractionMode('select');
      } else if (key === 'h' && !e.metaKey && !e.ctrlKey) {
        setInteractionMode('pan');
      } else if ((e.metaKey || e.ctrlKey) && key === 'd') {
        if (selectedNodes.length === 1) {
          e.preventDefault();
          handleNodeAction(selectedNodes[0].id, 'duplicate');
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodes.length > 0) {
          e.preventDefault();
          deleteNodesByIds(selectedNodes.map((n) => n.id));
        }
      }
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [overlay, addFilesToCanvas, selectedNodes, handleNodeAction, deleteNodesByIds]);

  const activeNodeForModal = useMemo(() => {
    if (!overlay || !('nodeId' in overlay) || !overlay.nodeId) return null;
    return nodes.find((n) => n.id === overlay.nodeId) ?? null;
  }, [overlay, nodes]);

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#f5f6fb] text-[#202132]"
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (overlay) return;
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length === 0) return;
        const point = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        void addFilesToCanvas(files, { tag: '上传', anchorPoint: point });
      }}
    >
      <ReactFlow
        nodes={nodes}
        edges={showEdges ? edges : []}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onMoveEnd={(_evt, vp) => setZoomPct(Math.round(vp.zoom * 100))}
        panOnDrag={interactionMode === 'pan' ? true : [1, 2]}
        selectionOnDrag={interactionMode === 'select'}
        panOnScroll
        zoomOnScroll
        minZoom={0.12}
        maxZoom={4}
        fitViewOptions={{ padding: 0.25 }}
        proOptions={{ hideAttribution: true }}
        deleteKeyCode={null}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.3}
          color="#cfd2e6"
        />

        {showMinimap && nodes.length > 0 && (
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            className="!bg-[#ffffff]/92 !border !border-[#e2e3ec] !rounded-xl !shadow-md !mb-14 !mr-3"
            nodeColor={() => '#635bdf'}
            maskColor="rgba(240, 241, 250, 0.72)"
          />
        )}

        {/* Top Floating Header */}
        <Panel position="top-left" className="!m-3 !right-3 pointer-events-none">
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-[#ffffff]/95 backdrop-blur border border-[#e2e3ec] shadow-[0_6px_24px_-12px_rgba(24,24,42,0.2)]">
              <img src="./pixel.svg" alt="" className="size-7" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tracking-tight text-[#202132]">
                    Pixel Studio
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-[#eeedff] text-[#554cca] text-[10px] font-semibold">
                    无限画布
                  </span>
                </div>
                <p className="text-[10px] text-[#676b82]">
                  {nodes.length === 0
                    ? '拖入图片、Ctrl+V 粘贴或使用 AI 生图开始创作'
                    : `共 ${nodes.length} 张素材 · 单击选中弹窗编辑 · 双击进 PS`}
                </p>
              </div>
            </div>

            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-[#ffffff]/95 backdrop-blur border border-[#e2e3ec] shadow-[0_6px_24px_-12px_rgba(24,24,42,0.2)]">
              <button
                type="button"
                onClick={() =>
                  setOverlay({
                    kind: 'ai',
                    mode: 'txt2img',
                    nodeId: null,
                    refFile: null,
                    refUrl: '',
                    refTitle: '',
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#665ef5] to-[#8758f6] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm hover:brightness-105 transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                AI 生图
              </button>

              <label className="studio-option flex items-center gap-1.5 font-medium text-[#202132] hover:bg-[#eeedff]">
                <Upload className="w-3.5 h-3.5 text-[#5952ce]" />
                <span>上传图片</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void addFilesToCanvas(Array.from(e.target.files), { tag: '上传' });
                    }
                    e.currentTarget.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  setOverlay({ kind: 'ps', nodeId: null, nodeIds: [], files: [], token: Date.now() })
                }
                className="studio-option flex items-center gap-1.5 hover:bg-[#eeedff]"
              >
                <Palette className="w-3.5 h-3.5 text-[#5952ce]" />
                <span>PS 空白画布</span>
              </button>

              <button
                type="button"
                onClick={() => setOverlay({ kind: 'ai-settings' })}
                title="配置 AI 生图 / 图生图接口"
                className="studio-option flex items-center gap-1.5 hover:bg-[#eeedff]"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    aiConfig.provider === 'mock-demo' ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
                <Settings2 className="w-3.5 h-3.5 text-[#5952ce]" />
                <span className="hidden sm:inline">AI 接口设置</span>
              </button>
            </div>
          </div>
        </Panel>

        {/* Left Figma Tool Dock */}
        <Panel position="center-left" className="!ml-3">
          <div className="flex flex-col gap-1.5 p-1.5 rounded-2xl bg-[#ffffff]/95 backdrop-blur border border-[#e2e3ec] shadow-[0_10px_30px_-12px_rgba(24,24,42,0.22)]">
            <button
              type="button"
              title="选择与框选工具 (V)"
              aria-pressed={interactionMode === 'select'}
              onClick={() => setInteractionMode('select')}
              className="p-2.5 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] aria-pressed:border-[#d5d1ff] text-[#45485f] hover:bg-[#f6f6fc]"
            >
              <MousePointer className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="抓手拖拽画布 (H)"
              aria-pressed={interactionMode === 'pan'}
              onClick={() => setInteractionMode('pan')}
              className="p-2.5 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] aria-pressed:border-[#d5d1ff] text-[#45485f] hover:bg-[#f6f6fc]"
            >
              <Hand className="w-4 h-4" />
            </button>
            <div className="h-px bg-[#e2e3ec] my-0.5" />
            <label
              title="添加图片到画布"
              className="p-2.5 rounded-xl text-[#45485f] hover:bg-[#eeedff] hover:text-[#554cca] flex items-center justify-center"
            >
              <ImagePlus className="w-4 h-4" />
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void addFilesToCanvas(Array.from(e.target.files), { tag: '上传' });
                  }
                  e.currentTarget.value = '';
                }}
              />
            </label>
            <button
              type="button"
              title="AI 文生图"
              onClick={() =>
                setOverlay({
                  kind: 'ai',
                  mode: 'txt2img',
                  nodeId: null,
                  refFile: null,
                  refUrl: '',
                  refTitle: '',
                })
              }
              className="p-2.5 rounded-xl text-[#45485f] hover:bg-[#eeedff] hover:text-[#554cca]"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="打开 PS 专业编辑器"
              onClick={() =>
                setOverlay({ kind: 'ps', nodeId: null, nodeIds: [], files: [], token: Date.now() })
              }
              className="p-2.5 rounded-xl text-[#45485f] hover:bg-[#eeedff] hover:text-[#554cca]"
            >
              <Palette className="w-4 h-4" />
            </button>
            <div className="h-px bg-[#e2e3ec] my-0.5" />
            <button
              type="button"
              title="画布图层列表"
              aria-pressed={showLayersDrawer}
              onClick={() => setShowLayersDrawer((v) => !v)}
              className="p-2.5 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] text-[#45485f] hover:bg-[#f6f6fc]"
            >
              <Layers className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="自动网格整理画布"
              disabled={nodes.length === 0}
              onClick={() => handleArrangeGrid(false)}
              className="p-2.5 rounded-xl text-[#45485f] hover:bg-[#eeedff] hover:text-[#554cca]"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </Panel>

        {/* Left Layers Drawer */}
        {showLayersDrawer && (
          <Panel position="top-left" className="!ml-16 !mt-20">
            <div className="w-64 max-h-[65vh] flex flex-col bg-[#ffffff]/96 backdrop-blur border border-[#e2e3ec] rounded-2xl shadow-[0_14px_38px_-14px_rgba(24,24,42,0.25)] overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[#e2e3ec] flex items-center justify-between text-xs font-semibold">
                <span>画布素材 ({nodes.length})</span>
                <button
                  type="button"
                  onClick={() => setShowLayersDrawer(false)}
                  className="text-[11px] text-[#676b82] hover:text-[#202132]"
                >
                  收起
                </button>
              </div>
              {nodes.length === 0 ? (
                <p className="p-4 text-[11px] text-[#676b82] text-center">暂无画布图片</p>
              ) : (
                <div className="p-2 space-y-1.5 overflow-y-auto">
                  {nodes.map((node) => (
                    <div
                      key={node.id}
                      onClick={() => {
                        setNodes((prev) =>
                          prev.map((n) => ({ ...n, selected: n.id === node.id }))
                        );
                        const w = Number(node.style?.width ?? 300);
                        const h = Number(node.style?.height ?? 220);
                        void setCenter(node.position.x + w / 2, node.position.y + h / 2, {
                          zoom: Math.max(0.85, getZoom()),
                          duration: 300,
                        });
                      }}
                      className={`flex items-center gap-2 p-1.5 rounded-xl cursor-pointer border text-xs transition ${
                        node.selected
                          ? 'bg-[#eeedff] border-[#cbc6ff]'
                          : 'bg-[#fafafe] border-transparent hover:border-[#e2e3ec]'
                      }`}
                    >
                      <img
                        src={node.data.url}
                        alt={node.data.title}
                        className="w-9 h-9 rounded-lg object-cover bg-checkerboard border border-[#e2e3ec] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate text-[11px]">{node.data.title}</p>
                        <p className="text-[10px] text-[#676b82]">
                          {node.data.sourceTag} · {node.data.naturalWidth}×{node.data.naturalHeight}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleNodeAction(node.id, 'toggle-lock');
                        }}
                        className="p-1 text-[#676b82] hover:text-[#202132]"
                      >
                        {node.data.locked ? <Lock className="w-3 h-3 text-amber-600" /> : <Unlock className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNodesByIds([node.id]);
                        }}
                        className="p-1 text-[#676b82] hover:text-rose-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Panel>
        )}

        {/* Multi-Selection Batch Bar */}
        {selectedNodes.length >= 2 && (
          <Panel position="top-center" className="!mt-20">
            <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-2xl bg-[#ffffff]/96 backdrop-blur border border-[#cbc6ff] shadow-[0_14px_38px_-12px_rgba(95,86,218,0.3)] text-xs">
              <span className="px-2 py-0.5 rounded-md bg-[#eeedff] text-[#554cca] font-semibold">
                已选 {selectedNodes.length} 张
              </span>
              <button
                type="button"
                onClick={() =>
                  setOverlay({
                    kind: 'ps',
                    nodeId: null,
                    nodeIds: selectedNodes.map((n) => n.id),
                    files: selectedNodes.map((n) => n.data.file),
                    token: Date.now(),
                  })
                }
                className="studio-option flex items-center gap-1 text-[#554cca] font-medium hover:bg-[#eeedff]"
              >
                <Layers className="w-3.5 h-3.5" />
                PS 合并图层
              </button>
              <button
                type="button"
                onClick={() =>
                  setOverlay({
                    kind: 'collage',
                    nodeIds: selectedNodes.map((n) => n.id),
                    files: selectedNodes.map((n) => n.data.file),
                    token: Date.now(),
                  })
                }
                className="studio-option flex items-center gap-1 hover:bg-[#eeedff]"
              >
                <Grid2x2 className="w-3.5 h-3.5 text-[#5952ce]" />
                多图拼接
              </button>
              <button
                type="button"
                onClick={() =>
                  setOverlay({
                    kind: 'compress',
                    nodeId: null,
                    files: selectedNodes.map((n) => n.data.file),
                    token: Date.now(),
                  })
                }
                className="studio-option flex items-center gap-1 hover:bg-[#eeedff]"
              >
                <FileDown className="w-3.5 h-3.5 text-[#5952ce]" />
                批量压缩
              </button>
              <button
                type="button"
                onClick={() => handleArrangeGrid(true)}
                className="studio-option flex items-center gap-1 hover:bg-[#eeedff]"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-[#5952ce]" />
                整齐排列
              </button>
              <button
                type="button"
                onClick={() => deleteNodesByIds(selectedNodes.map((n) => n.id))}
                className="studio-option text-rose-600 hover:bg-rose-50"
              >
                批量删除
              </button>
            </div>
          </Panel>
        )}

        {/* Bottom Floating Viewport Controls */}
        <Panel position="bottom-center" className="!mb-3">
          <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-2xl bg-[#ffffff]/95 backdrop-blur border border-[#e2e3ec] shadow-[0_8px_26px_-10px_rgba(24,24,42,0.22)] text-xs">
            <button
              type="button"
              title="缩小"
              onClick={() => void zoomOut({ duration: 200 })}
              className="p-1.5 rounded-lg hover:bg-[#eeedff] text-[#45485f]"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="适应画布"
              onClick={() => void fitView({ padding: 0.25, duration: 300 })}
              className="px-2 py-1 rounded-lg hover:bg-[#eeedff] font-mono text-[11px] min-w-[52px] text-center"
            >
              {zoomPct}%
            </button>
            <button
              type="button"
              title="放大"
              onClick={() => void zoomIn({ duration: 200 })}
              className="p-1.5 rounded-lg hover:bg-[#eeedff] text-[#45485f]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <span className="h-4 w-px bg-[#e2e3ec] mx-0.5" />
            <button
              type="button"
              title="居中显示全部素材"
              onClick={() => void fitView({ padding: 0.22, duration: 300 })}
              className="p-1.5 rounded-lg hover:bg-[#eeedff] text-[#45485f]"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title={showEdges ? '隐藏衍生连线' : '显示衍生连线'}
              aria-pressed={showEdges}
              onClick={() => setShowEdges((v) => !v)}
              className="p-1.5 rounded-lg aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] text-[#45485f] hover:bg-[#f6f6fc]"
            >
              <GitBranch className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title={showMinimap ? '隐藏小地图' : '显示小地图'}
              aria-pressed={showMinimap}
              onClick={() => setShowMinimap((v) => !v)}
              className="p-1.5 rounded-lg aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] text-[#45485f] hover:bg-[#f6f6fc]"
            >
              <MapIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </Panel>
      </ReactFlow>

      {/* Empty Canvas Onboarding Card */}
      {nodes.length === 0 && !overlay && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
          <div className="pointer-events-auto max-w-lg w-full bg-[#ffffff]/96 backdrop-blur border border-[#e2e3ec] rounded-3xl p-6 sm:p-8 shadow-[0_26px_70px_-28px_rgba(85,84,132,0.38)] text-center space-y-5">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#eeedff] text-[#554cca] flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1c1b26]">
                Figma 式无限视觉工坊
              </h1>
              <p className="text-xs sm:text-sm text-[#676b82] leading-relaxed">
                把多张图片平铺在无限画布上：单击任意图片弹出 AI 抠图、高清修复、3D 样机、压缩或 AI 图生图；双击进入全功能 PS 编辑器。
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="btn-tactile-primary py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4" />
                上传图片
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void addFilesToCanvas(Array.from(e.target.files), { tag: '上传' });
                    }
                    e.currentTarget.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setOverlay({
                    kind: 'ai',
                    mode: 'txt2img',
                    nodeId: null,
                    refFile: null,
                    refUrl: '',
                    refTitle: '',
                  })
                }
                className="studio-option py-2.5 px-3 rounded-xl font-semibold text-[#554cca] flex items-center justify-center gap-1.5 hover:bg-[#eeedff]"
              >
                <Sparkles className="w-4 h-4" />
                AI 生成画布图
              </button>
              <button
                type="button"
                onClick={async () => {
                  const samples = await createSampleImageFiles();
                  await addFilesToCanvas(samples, { tag: '示例' });
                }}
                className="studio-option py-2.5 px-3 rounded-xl font-medium flex items-center justify-center gap-1.5 hover:bg-[#eeedff]"
              >
                <ImagePlus className="w-4 h-4 text-[#5952ce]" />
                载入示例图片
              </button>
            </div>
            <p className="text-[11px] text-[#83879e]">
              支持直接拖放文件到画布 · 支持 <kbd className="px-1.5 py-0.5 rounded bg-[#f3f4fa] border border-[#e2e3ec]">Ctrl+V</kbd> 粘贴 · 滚轮缩放 / 按住空格或右键平移
            </p>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-[#202132]/92 text-white text-xs font-medium shadow-lg pointer-events-none">
          {toast}
        </div>
      )}

      {/* Modal Overlays for Focused Tools */}
      <StudioModal
        open={overlay?.kind === 'matting'}
        title="AI 抠图工作室"
        subtitle="智能识别主体、SAM 点选/框选与发丝精修，完成后一键放回画布"
        onClose={() => setOverlay(null)}
      >
        {overlay?.kind === 'matting' && (
          <Suspense fallback={<div className="py-20 text-center text-xs text-[#676b82]">正在加载 AI 抠图引擎…</div>}>
            <MattingStudio
              active
              externalFile={overlay.file ? { file: overlay.file, token: overlay.token } : null}
              canReplaceCanvasNode={Boolean(overlay.nodeId)}
              onApplyToCanvas={(payload) => void handleApplyFromTool(overlay.nodeId, payload)}
              onSendToEditor={(file) =>
                setOverlay({
                  kind: 'ps',
                  nodeId: overlay.nodeId,
                  nodeIds: overlay.nodeId ? [overlay.nodeId] : [],
                  files: [file],
                  token: Date.now(),
                })
              }
              onSendToRestore={(file) =>
                setOverlay({ kind: 'restore', nodeId: overlay.nodeId, file, token: Date.now() })
              }
              onSendToMockup={(file) =>
                setOverlay({ kind: 'mockup', nodeId: overlay.nodeId, file, token: Date.now() })
              }
              onSendToCompress={(file) =>
                setOverlay({ kind: 'compress', nodeId: overlay.nodeId, files: [file], token: Date.now() })
              }
            />
          </Suspense>
        )}
      </StudioModal>

      <StudioModal
        open={overlay?.kind === 'restore'}
        title="高清修复与 AI 超分"
        subtitle="降噪锐化与 2× / 4× 放大重建，支持一键放回或替换画布图片"
        onClose={() => setOverlay(null)}
      >
        {overlay?.kind === 'restore' && (
          <Suspense fallback={<div className="py-20 text-center text-xs text-[#676b82]">正在加载高清修复引擎…</div>}>
            <RestoreStudio
              active
              externalFile={overlay.file}
              canReplaceCanvasNode={Boolean(overlay.nodeId)}
              onApplyToCanvas={(payload) => void handleApplyFromTool(overlay.nodeId, payload)}
              onSendToEditor={(file) =>
                setOverlay({
                  kind: 'ps',
                  nodeId: overlay.nodeId,
                  nodeIds: overlay.nodeId ? [overlay.nodeId] : [],
                  files: [file],
                  token: Date.now(),
                })
              }
              onSendToCompress={(file) =>
                setOverlay({ kind: 'compress', nodeId: overlay.nodeId, files: [file], token: Date.now() })
              }
              onSendToMockup={(file) =>
                setOverlay({ kind: 'mockup', nodeId: overlay.nodeId, file, token: Date.now() })
              }
            />
          </Suspense>
        )}
      </StudioModal>

      <StudioModal
        open={overlay?.kind === 'mockup'}
        title="3D 样机展示与宣传片"
        subtitle="将画布图片贴合到 iPhone / Android / iPad / Watch 样机，生成渲染图放回画布"
        onClose={() => setOverlay(null)}
      >
        {overlay?.kind === 'mockup' && (
          <Suspense fallback={<div className="py-20 text-center text-xs text-[#676b82]">正在加载 3D 样机引擎…</div>}>
            <MockupStudio
              active
              externalFile={overlay.file ? { file: overlay.file, token: overlay.token } : null}
              onApplyToCanvas={(payload) => void handleApplyFromTool(overlay.nodeId, payload)}
            />
          </Suspense>
        )}
      </StudioModal>

      <StudioModal
        open={overlay?.kind === 'compress'}
        title="图片压缩与格式转换"
        subtitle="本地 WebP / JPG / PNG / AVIF 试压与批量打包，支持将结果放回画布"
        onClose={() => setOverlay(null)}
      >
        {overlay?.kind === 'compress' && (
          <Suspense fallback={<div className="py-20 text-center text-xs text-[#676b82]">正在加载编解码模块…</div>}>
            <CompressAndConvert
              externalFiles={{ files: overlay.files, token: overlay.token }}
              onApplyToCanvas={(payload) => void handleApplyFromTool(overlay.nodeId, payload)}
            />
          </Suspense>
        )}
      </StudioModal>

      <StudioModal
        open={overlay?.kind === 'quick' || overlay?.kind === 'collage'}
        title={overlay?.kind === 'collage' ? '多图拼接排版' : '快捷精修工具箱'}
        subtitle="裁剪、旋转、圆角、平铺水印、马赛克、主色调与图标包生成"
        onClose={() => setOverlay(null)}
      >
        {(overlay?.kind === 'quick' || overlay?.kind === 'collage') && (
          <Suspense fallback={<div className="py-20 text-center text-xs text-[#676b82]">正在加载编辑工具箱…</div>}>
            <QuickToolkit
              active
              modalMode
              initialTab={overlay.kind === 'collage' ? 'collage' : 'single'}
              externalSingleFile={
                overlay.kind === 'quick' && overlay.file
                  ? { file: overlay.file, token: overlay.token }
                  : null
              }
              externalCollageFiles={
                overlay.kind === 'collage'
                  ? { files: overlay.files, token: overlay.token }
                  : null
              }
              canReplaceCanvasNode={overlay.kind === 'quick' && Boolean(overlay.nodeId)}
              onApplyToCanvas={(payload) =>
                void handleApplyFromTool(overlay.kind === 'quick' ? overlay.nodeId : null, payload)
              }
              onSendToRestore={(file) =>
                setOverlay({
                  kind: 'restore',
                  nodeId: overlay.kind === 'quick' ? overlay.nodeId : null,
                  file,
                  token: Date.now(),
                })
              }
              onSendToMockup={(file) =>
                setOverlay({
                  kind: 'mockup',
                  nodeId: overlay.kind === 'quick' ? overlay.nodeId : null,
                  file,
                  token: Date.now(),
                })
              }
              onSendToCompress={(file) =>
                setOverlay({
                  kind: 'compress',
                  nodeId: overlay.kind === 'quick' ? overlay.nodeId : null,
                  files: [file],
                  token: Date.now(),
                })
              }
            />
          </Suspense>
        )}
      </StudioModal>

      <StudioModal
        open={overlay?.kind === 'ai'}
        title={overlay?.kind === 'ai' && overlay.mode === 'img2img' ? 'AI 图生图衍生' : 'AI 文生图工作台'}
        subtitle="已预留可插拔 AI 生图接口，支持即刻演示或接入 OpenAI / Flux / 自建 ComfyUI 网关"
        maxWidthClass="max-w-[680px]"
        onClose={() => setOverlay(null)}
      >
        {overlay?.kind === 'ai' && (
          <AiGenerateModal
            initialMode={overlay.mode}
            referenceImage={
              overlay.refFile
                ? { file: overlay.refFile, url: overlay.refUrl, title: overlay.refTitle }
                : null
            }
            providerConfig={aiConfig}
            onOpenSettings={() => setOverlay({ kind: 'ai-settings' })}
            onGenerated={(result, meta) => void handleAiGenerated(result, meta, overlay.nodeId)}
          />
        )}
      </StudioModal>

      <StudioModal
        open={overlay?.kind === 'ai-settings'}
        title="AI 生图接口配置（预留扩展）"
        subtitle="配置后自动切换为真实 AI 模型出图；密钥仅保存于本地浏览器"
        maxWidthClass="max-w-[680px]"
        onClose={() => setOverlay(null)}
      >
        {overlay?.kind === 'ai-settings' && (
          <AiSettingsModal
            config={aiConfig}
            onSave={(next) => {
              setAiConfig(next);
              notify(`已切换生图接口：${next.provider}`);
            }}
            onClose={() => setOverlay(null)}
          />
        )}
      </StudioModal>

      {/* Fullscreen PS Editor Page */}
      {overlay?.kind === 'ps' && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-[#fafafe] flex items-center justify-center text-xs text-[#676b82]">
              正在启动 PS 专业图像编辑器…
            </div>
          }
        >
          <PsEditorStudio
            active
            externalFiles={
              overlay.files.length > 0 ? { files: overlay.files, token: overlay.token } : null
            }
            canReplaceCanvasNode={Boolean(overlay.nodeId && activeNodeForModal)}
            onApplyToCanvas={(payload) => void handleApplyFromTool(overlay.nodeId, payload)}
            onClose={() => setOverlay(null)}
            onSendToMatting={(file) =>
              setOverlay({ kind: 'matting', nodeId: overlay.nodeId, file, token: Date.now() })
            }
            onSendToRestore={(file) =>
              setOverlay({ kind: 'restore', nodeId: overlay.nodeId, file, token: Date.now() })
            }
            onSendToMockup={(file) =>
              setOverlay({ kind: 'mockup', nodeId: overlay.nodeId, file, token: Date.now() })
            }
            onSendToCompress={(file) =>
              setOverlay({ kind: 'compress', nodeId: overlay.nodeId, files: [file], token: Date.now() })
            }
          />
        </Suspense>
      )}
    </div>
  );
};

export const InfiniteCanvasStudio: React.FC = () => (
  <ReactFlowProvider>
    <InfiniteCanvasWorkspace />
  </ReactFlowProvider>
);
