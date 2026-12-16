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
  Moon,
  MousePointer,
  Paintbrush,
  Palette,
  Plus,
  RotateCcw,
  Settings2,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { CanvasImageNode } from './CanvasImageNode';
import {
  CanvasInlineToolPanel,
  type InlinePanelState,
  type InlineTargetNode,
} from './CanvasInlineToolPanel';
import { StudioModal } from './StudioModal';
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
  InlineToolKind,
} from '../types/canvas';
import {
  computeAutoGridLayout,
  computeDerivedNodePosition,
  computeDisplaySize,
} from '../utils/canvasLayout';
import {
  CANVAS_BG_PRESETS,
  DEFAULT_CANVAS_BG,
  computeDotColorForBg,
  loadCanvasTheme,
  loadCustomCanvasBg,
  normalizeHexColor,
  saveCanvasTheme,
  saveCustomCanvasBg,
  type CanvasUiTheme,
} from '../utils/canvasTheme';

const MockupStudio = lazy(() =>
  import('./MockupStudio').then((m) => ({ default: m.MockupStudio }))
);
const PsEditorStudio = lazy(() =>
  import('./PsEditorStudio').then((m) => ({ default: m.PsEditorStudio }))
);

type CanvasNode = Node<CanvasImageNodeData, 'imageNode'>;

type FullOverlay =
  | { kind: 'mockup'; nodeId: string | null; file: File | null; token: number }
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
    makeCard('studio-hero.png', ['#635bdf', '#ec4899'], 'Pixel Studio', '无限画布 · 悬浮工具栏即点即用', 960, 720),
    makeCard('product-card.png', ['#0ea5e9', '#6366f1'], 'PS + 3D 样机', '支持悬浮精修与独立画布底色', 760, 960),
  ]);
}

function initialFullOverlayFromUrl(): FullOverlay {
  if (requestedDevice()) {
    return { kind: 'mockup', nodeId: null, file: null, token: Date.now() };
  }
  const tool = new URLSearchParams(window.location.search).get('tool');
  if (tool === 'toolkit') {
    return { kind: 'ps', nodeId: null, nodeIds: [], files: [], token: Date.now() };
  }
  return null;
}

function toInlineTarget(node: CanvasNode): InlineTargetNode {
  return {
    id: node.id,
    title: node.data.title,
    file: node.data.file,
    url: node.data.url,
    naturalWidth: node.data.naturalWidth,
    naturalHeight: node.data.naturalHeight,
  };
}

const InfiniteCanvasWorkspace: React.FC = () => {
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const { screenToFlowPosition, fitView, zoomIn, zoomOut, setCenter, getZoom } = useReactFlow();

  const [interactionMode, setInteractionMode] = useState<CanvasInteractionMode>('select');
  const [showLayersDrawer, setShowLayersDrawer] = useState(false);
  const [showBgPopover, setShowBgPopover] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showEdges, setShowEdges] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);

  const [uiTheme, setUiTheme] = useState<CanvasUiTheme>(() => loadCanvasTheme());
  const [customCanvasBg, setCustomCanvasBg] = useState<string | null>(() => loadCustomCanvasBg());
  const [hexDraft, setHexDraft] = useState<string>(() => loadCustomCanvasBg() ?? DEFAULT_CANVAS_BG.light);

  const [inlinePanel, setInlinePanel] = useState<InlinePanelState | null>(null);
  const [fullOverlay, setFullOverlay] = useState<FullOverlay>(initialFullOverlayFromUrl);
  const [aiConfig, setAiConfig] = useState<AiImageProviderConfig>(() => loadAiProviderConfig());
  const [toast, setToast] = useState<string | null>(null);

  const nodesRef = useRef<CanvasNode[]>([]);
  nodesRef.current = nodes;
  const toastTimerRef = useRef<number | null>(null);
  const actionHandlerRef = useRef<(nodeId: string, action: CanvasActionKind) => void>(() => {});
  const createdUrlsRef = useRef<Set<string>>(new Set());

  const isDark = uiTheme === 'dark';
  const effectiveCanvasBg = customCanvasBg ?? DEFAULT_CANVAS_BG[uiTheme];
  const dotColor = useMemo(() => computeDotColorForBg(effectiveCanvasBg), [effectiveCanvasBg]);

  useEffect(() => {
    setHexDraft(effectiveCanvasBg);
  }, [effectiveCanvasBg]);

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

  const activeNodeToolInfo = useMemo<{ nodeId: string | null; tool: InlineToolKind | null }>(() => {
    if (!inlinePanel) return { nodeId: null, tool: null };
    if (inlinePanel.kind === 'matting') return { nodeId: inlinePanel.node.id, tool: 'matting' };
    if (inlinePanel.kind === 'restore') return { nodeId: inlinePanel.node.id, tool: 'restore' };
    if (inlinePanel.kind === 'quick') return { nodeId: inlinePanel.node.id, tool: 'quick' };
    if (inlinePanel.kind === 'compress' && inlinePanel.nodes.length === 1) {
      return { nodeId: inlinePanel.nodes[0].id, tool: 'compress' };
    }
    if (inlinePanel.kind === 'ai' && inlinePanel.mode === 'img2img' && inlinePanel.node) {
      return { nodeId: inlinePanel.node.id, tool: 'ai-img2img' };
    }
    return { nodeId: null, tool: null };
  }, [inlinePanel]);

  // Sync UI theme & active tool highlight onto CanvasImageNode data
  useEffect(() => {
    setNodes((prev) => {
      let changed = false;
      const next = prev.map((n) => {
        const expectedTool = activeNodeToolInfo.nodeId === n.id ? activeNodeToolInfo.tool : null;
        if (n.data.uiTheme === uiTheme && (n.data.activeInlineTool ?? null) === expectedTool) {
          return n;
        }
        changed = true;
        return {
          ...n,
          data: {
            ...n.data,
            uiTheme,
            activeInlineTool: expectedTool,
          },
        };
      });
      return changed ? next : prev;
    });
  }, [uiTheme, activeNodeToolInfo, setNodes]);

  // Close node-bound inline panel if its target node is deselected or deleted
  useEffect(() => {
    if (!inlinePanel) return;
    if (inlinePanel.kind === 'matting' || inlinePanel.kind === 'restore' || inlinePanel.kind === 'quick') {
      const stillSelected = selectedNodes.some((n) => n.id === inlinePanel.node.id);
      if (!stillSelected) setInlinePanel(null);
    }
  }, [selectedNodes, inlinePanel]);

  const handleToggleTheme = () => {
    const next: CanvasUiTheme = uiTheme === 'light' ? 'dark' : 'light';
    setUiTheme(next);
    saveCanvasTheme(next);
    notify(next === 'dark' ? '已切换深色界面' : '已切换浅色界面');
  };

  const handleSetCustomBg = (hex: string | null) => {
    setCustomCanvasBg(hex);
    saveCustomCanvasBg(hex);
  };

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
              uiTheme,
              activeInlineTool: null,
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
    [notify, screenToFlowPosition, setEdges, setNodes, fitView, uiTheme]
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
      const info = toInlineTarget(target);
      const now = Date.now();

      switch (action) {
        case 'matting':
          setInlinePanel((prev) =>
            prev?.kind === 'matting' && prev.node.id === nodeId ? null : { kind: 'matting', node: info }
          );
          return;
        case 'restore':
          setInlinePanel((prev) =>
            prev?.kind === 'restore' && prev.node.id === nodeId ? null : { kind: 'restore', node: info }
          );
          return;
        case 'compress':
          setInlinePanel((prev) =>
            prev?.kind === 'compress' && prev.nodes.length === 1 && prev.nodes[0].id === nodeId
              ? null
              : { kind: 'compress', nodes: [info] }
          );
          return;
        case 'quick':
          setInlinePanel((prev) =>
            prev?.kind === 'quick' && prev.node.id === nodeId ? null : { kind: 'quick', node: info }
          );
          return;
        case 'ai-img2img':
          setInlinePanel((prev) =>
            prev?.kind === 'ai' && prev.mode === 'img2img' && prev.node?.id === nodeId
              ? null
              : { kind: 'ai', mode: 'img2img', node: info }
          );
          return;
        case 'ps':
          setFullOverlay({ kind: 'ps', nodeId, nodeIds: [nodeId], files: [target.data.file], token: now });
          return;
        case 'mockup':
          setFullOverlay({ kind: 'mockup', nodeId, file: target.data.file, token: now });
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
      setFullOverlay(null);
      setInlinePanel(null);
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
      setInlinePanel(null);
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

  const handleOpenTopMockup = () => {
    const selected = selectedNodes.length === 1 ? selectedNodes[0] : null;
    setFullOverlay({
      kind: 'mockup',
      nodeId: selected?.id ?? null,
      file: selected?.data.file ?? null,
      token: Date.now(),
    });
  };

  // Global clipboard paste & Figma keyboard shortcuts when no full overlay is open
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (fullOverlay) return;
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
      if (fullOverlay) return;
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
  }, [fullOverlay, addFilesToCanvas, selectedNodes, handleNodeAction, deleteNodesByIds]);

  const activeNodeForOverlay = useMemo(() => {
    if (!fullOverlay || !fullOverlay.nodeId) return null;
    return nodes.find((n) => n.id === fullOverlay.nodeId) ?? null;
  }, [fullOverlay, nodes]);

  const chromeCardCls = isDark
    ? 'bg-[#1b1d2b]/95 border-[#31354e] text-[#eef0ff] shadow-[0_8px_28px_-10px_rgba(0,0,0,0.55)] canvas-dark'
    : 'bg-[#ffffff]/95 border-[#e2e3ec] text-[#202132] shadow-[0_6px_24px_-12px_rgba(24,24,42,0.2)]';
  const mutedTextCls = isDark ? 'text-[#9aa0bc]' : 'text-[#676b82]';

  return (
    <div
      style={{ backgroundColor: effectiveCanvasBg }}
      className={`relative w-screen h-screen overflow-hidden transition-colors duration-200 ${
        isDark ? 'text-[#eef0ff]' : 'text-[#202132]'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (fullOverlay) return;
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
        onPaneClick={() => setShowBgPopover(false)}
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
          size={1.35}
          color={dotColor}
        />

        {showMinimap && nodes.length > 0 && (
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            className={`!rounded-xl !shadow-md !mb-14 !mr-3 !border ${
              isDark ? '!bg-[#1b1d2b]/92 !border-[#31354e]' : '!bg-[#ffffff]/92 !border-[#e2e3ec]'
            }`}
            nodeColor={() => '#635bdf'}
            maskColor={isDark ? 'rgba(14, 16, 26, 0.72)' : 'rgba(240, 241, 250, 0.72)'}
          />
        )}

        {/* Top Floating Header */}
        <Panel position="top-left" className="!m-3 !right-3 pointer-events-none">
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div
              className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-2xl backdrop-blur border ${chromeCardCls}`}
            >
              <img src="./pixel.svg" alt="" className="size-7" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tracking-tight">Pixel Studio</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                      isDark ? 'bg-[#2b2954] text-[#c7c2ff]' : 'bg-[#eeedff] text-[#554cca]'
                    }`}
                  >
                    无限画布
                  </span>
                </div>
                <p className={`text-[10px] ${mutedTextCls}`}>
                  {nodes.length === 0
                    ? '拖入图片、Ctrl+V 粘贴或使用 AI 生图开始创作'
                    : `共 ${nodes.length} 张素材 · 选中弹出悬浮栏 · 双击进 PS`}
                </p>
              </div>
            </div>

            <div
              className={`pointer-events-auto relative flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-2xl backdrop-blur border ${chromeCardCls}`}
            >
              <button
                type="button"
                onClick={() =>
                  setInlinePanel((prev) =>
                    prev?.kind === 'ai' && prev.mode === 'txt2img'
                      ? null
                      : { kind: 'ai', mode: 'txt2img', node: null }
                  )
                }
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#665ef5] to-[#8758f6] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm hover:brightness-105 transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                AI 生图
              </button>

              <label className="studio-option flex items-center gap-1.5 font-medium hover:bg-[#eeedff]">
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
                onClick={handleOpenTopMockup}
                title="打开 3D 样机工作室（选中图片时自动载入屏幕）"
                className="studio-option flex items-center gap-1.5 font-medium text-[#5952ce] hover:bg-[#eeedff]"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>3D 样机</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setFullOverlay({ kind: 'ps', nodeId: null, nodeIds: [], files: [], token: Date.now() })
                }
                className="studio-option flex items-center gap-1.5 hover:bg-[#eeedff]"
              >
                <Palette className="w-3.5 h-3.5 text-[#5952ce]" />
                <span>PS 空白画布</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setInlinePanel((prev) => (prev?.kind === 'ai-settings' ? null : { kind: 'ai-settings' }))
                }
                title="配置 AI 生图 / 图生图接口"
                className="studio-option flex items-center gap-1.5 hover:bg-[#eeedff]"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    aiConfig.provider === 'mock-demo' ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
                <Settings2 className="w-3.5 h-3.5 text-[#5952ce]" />
                <span className="hidden lg:inline">AI 接口</span>
              </button>

              <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#31354e]' : 'bg-[#e2e3ec]'}`} />

              {/* Independent Canvas Background Color Picker */}
              <button
                type="button"
                aria-expanded={showBgPopover}
                onClick={() => setShowBgPopover((v) => !v)}
                title="单独修改画布背景色"
                className="studio-option flex items-center gap-1.5"
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                  style={{ backgroundColor: effectiveCanvasBg }}
                />
                <Paintbrush className="w-3.5 h-3.5 text-[#5952ce]" />
                <span className="hidden md:inline">画布底色</span>
              </button>

              {/* Light / Dark UI Theme Toggle */}
              <button
                type="button"
                onClick={handleToggleTheme}
                title={isDark ? '切换到浅色主题' : '切换到深色主题'}
                className="studio-option flex items-center gap-1"
              >
                {isDark ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-[#5952ce]" />
                )}
                <span className="hidden md:inline">{isDark ? '浅色' : '深色'}</span>
              </button>

              {/* Canvas Background Color Popover */}
              {showBgPopover && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute right-0 top-[calc(100%+8px)] w-64 p-3 rounded-2xl border backdrop-blur-md z-30 space-y-3 text-xs ${chromeCardCls}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">画布背景色（独立设置）</span>
                    {customCanvasBg && (
                      <button
                        type="button"
                        onClick={() => handleSetCustomBg(null)}
                        className="text-[11px] text-[#6a64ec] flex items-center gap-0.5 hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" />
                        随主题默认
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {CANVAS_BG_PRESETS.map((preset) => {
                      const active = effectiveCanvasBg.toLowerCase() === preset.hex;
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          onClick={() => handleSetCustomBg(preset.hex)}
                          title={`${preset.label} (${preset.hex})`}
                          className={`flex flex-col items-center gap-1 p-1.5 rounded-lg border text-[10px] transition ${
                            active
                              ? 'border-[#635bdf] ring-1 ring-[#635bdf]'
                              : isDark
                                ? 'border-[#31354e] hover:border-[#5f56da]'
                                : 'border-[#e2e3ec] hover:border-[#8b86f7]'
                          }`}
                        >
                          <span
                            className="w-5 h-5 rounded-full border border-black/15"
                            style={{ backgroundColor: preset.hex }}
                          />
                          <span className="truncate w-full text-center">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="color"
                      aria-label="自定义画布颜色"
                      value={normalizeHexColor(effectiveCanvasBg) ?? '#f5f6fb'}
                      onChange={(e) => handleSetCustomBg(e.target.value)}
                      className="w-8 h-8 rounded-lg border border-[#e2e3ec] cursor-pointer p-0.5 bg-transparent shrink-0"
                    />
                    <input
                      type="text"
                      value={hexDraft}
                      onChange={(e) => {
                        setHexDraft(e.target.value);
                        const norm = normalizeHexColor(e.target.value);
                        if (norm) handleSetCustomBg(norm);
                      }}
                      placeholder="#f5f6fb"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border font-mono text-xs outline-none focus:border-[#5f56da]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </Panel>

        {/* Left Figma Tool Dock */}
        <Panel position="center-left" className="!ml-3">
          <div
            className={`flex flex-col gap-1.5 p-1.5 rounded-2xl backdrop-blur border ${chromeCardCls}`}
          >
            <button
              type="button"
              title="选择与框选工具 (V)"
              aria-pressed={interactionMode === 'select'}
              onClick={() => setInteractionMode('select')}
              className="p-2.5 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] aria-pressed:border-[#d5d1ff] hover:bg-[#eeedff]/40"
            >
              <MousePointer className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="抓手拖拽画布 (H)"
              aria-pressed={interactionMode === 'pan'}
              onClick={() => setInteractionMode('pan')}
              className="p-2.5 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] aria-pressed:border-[#d5d1ff] hover:bg-[#eeedff]/40"
            >
              <Hand className="w-4 h-4" />
            </button>
            <div className={`h-px my-0.5 ${isDark ? 'bg-[#31354e]' : 'bg-[#e2e3ec]'}`} />
            <label
              title="添加图片到画布"
              className="p-2.5 rounded-xl hover:bg-[#eeedff]/50 hover:text-[#554cca] flex items-center justify-center"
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
                setInlinePanel((prev) =>
                  prev?.kind === 'ai' && prev.mode === 'txt2img'
                    ? null
                    : { kind: 'ai', mode: 'txt2img', node: null }
                )
              }
              className="p-2.5 rounded-xl hover:bg-[#eeedff]/50 hover:text-[#554cca]"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="打开 PS 专业编辑器"
              onClick={() =>
                setFullOverlay({ kind: 'ps', nodeId: null, nodeIds: [], files: [], token: Date.now() })
              }
              className="p-2.5 rounded-xl hover:bg-[#eeedff]/50 hover:text-[#554cca]"
            >
              <Palette className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="打开 3D 样机工作室"
              onClick={handleOpenTopMockup}
              className="p-2.5 rounded-xl hover:bg-[#eeedff]/50 hover:text-[#554cca]"
            >
              <Smartphone className="w-4 h-4" />
            </button>
            <div className={`h-px my-0.5 ${isDark ? 'bg-[#31354e]' : 'bg-[#e2e3ec]'}`} />
            <button
              type="button"
              title="画布图层列表"
              aria-pressed={showLayersDrawer}
              onClick={() => setShowLayersDrawer((v) => !v)}
              className="p-2.5 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
            >
              <Layers className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="自动网格整理画布"
              disabled={nodes.length === 0}
              onClick={() => handleArrangeGrid(false)}
              className="p-2.5 rounded-xl hover:bg-[#eeedff]/50 hover:text-[#554cca]"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </Panel>

        {/* Left Layers Drawer */}
        {showLayersDrawer && (
          <Panel position="top-left" className="!ml-16 !mt-20">
            <div
              className={`w-64 max-h-[65vh] flex flex-col backdrop-blur border rounded-2xl overflow-hidden ${chromeCardCls}`}
            >
              <div
                className={`px-3.5 py-2.5 border-b flex items-center justify-between text-xs font-semibold ${
                  isDark ? 'border-[#31354e]' : 'border-[#e2e3ec]'
                }`}
              >
                <span>画布素材 ({nodes.length})</span>
                <button
                  type="button"
                  onClick={() => setShowLayersDrawer(false)}
                  className={`text-[11px] ${mutedTextCls}`}
                >
                  收起
                </button>
              </div>
              {nodes.length === 0 ? (
                <p className={`p-4 text-[11px] text-center ${mutedTextCls}`}>暂无画布图片</p>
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
                          ? isDark
                            ? 'bg-[#2b2954] border-[#5f56da]'
                            : 'bg-[#eeedff] border-[#cbc6ff]'
                          : isDark
                            ? 'bg-[#222536] border-transparent hover:border-[#3c4160]'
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
                        <p className={`text-[10px] ${mutedTextCls}`}>
                          {node.data.sourceTag} · {node.data.naturalWidth}×{node.data.naturalHeight}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleNodeAction(node.id, 'toggle-lock');
                        }}
                        className={`p-1 ${mutedTextCls}`}
                      >
                        {node.data.locked ? <Lock className="w-3 h-3 text-amber-500" /> : <Unlock className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNodesByIds([node.id]);
                        }}
                        className={`p-1 hover:text-rose-500 ${mutedTextCls}`}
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
            <div
              className={`flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-2xl backdrop-blur border text-xs ${chromeCardCls}`}
            >
              <span
                className={`px-2 py-0.5 rounded-md font-semibold ${
                  isDark ? 'bg-[#2b2954] text-[#c7c2ff]' : 'bg-[#eeedff] text-[#554cca]'
                }`}
              >
                已选 {selectedNodes.length} 张
              </span>
              <button
                type="button"
                onClick={() =>
                  setFullOverlay({
                    kind: 'ps',
                    nodeId: null,
                    nodeIds: selectedNodes.map((n) => n.id),
                    files: selectedNodes.map((n) => n.data.file),
                    token: Date.now(),
                  })
                }
                className="studio-option flex items-center gap-1 text-[#5952ce] font-medium"
              >
                <Layers className="w-3.5 h-3.5" />
                PS 合并图层
              </button>
              <button
                type="button"
                onClick={() =>
                  setInlinePanel({ kind: 'collage', nodes: selectedNodes.map(toInlineTarget) })
                }
                className="studio-option flex items-center gap-1"
              >
                <Grid2x2 className="w-3.5 h-3.5 text-[#5952ce]" />
                多图拼接
              </button>
              <button
                type="button"
                onClick={() =>
                  setInlinePanel({ kind: 'compress', nodes: selectedNodes.map(toInlineTarget) })
                }
                className="studio-option flex items-center gap-1"
              >
                <FileDown className="w-3.5 h-3.5 text-[#5952ce]" />
                批量压缩
              </button>
              <button
                type="button"
                onClick={() => handleArrangeGrid(true)}
                className="studio-option flex items-center gap-1"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-[#5952ce]" />
                整齐排列
              </button>
              <button
                type="button"
                onClick={() => deleteNodesByIds(selectedNodes.map((n) => n.id))}
                className="studio-option text-rose-500"
              >
                批量删除
              </button>
            </div>
          </Panel>
        )}

        {/* Non-Blocking Inline Floating Tool Panel (Right Side of Canvas) */}
        {inlinePanel && (
          <Panel position="top-right" className="!mt-20 !mr-3">
            <CanvasInlineToolPanel
              panel={inlinePanel}
              uiTheme={uiTheme}
              aiConfig={aiConfig}
              onSaveAiConfig={(next) => {
                setAiConfig(next);
                notify(`已切换生图接口：${next.provider}`);
              }}
              onSwitchPanel={setInlinePanel}
              onApplyToCanvas={(sourceId, payload) => void handleApplyFromTool(sourceId, payload)}
              onAiGenerated={(res, meta, sourceId) => void handleAiGenerated(res, meta, sourceId)}
            />
          </Panel>
        )}

        {/* Bottom Floating Viewport Controls */}
        <Panel position="bottom-center" className="!mb-3">
          <div
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-2xl backdrop-blur border text-xs ${chromeCardCls}`}
          >
            <button
              type="button"
              title="缩小"
              onClick={() => void zoomOut({ duration: 200 })}
              className="p-1.5 rounded-lg hover:bg-[#eeedff]/40"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="适应画布"
              onClick={() => void fitView({ padding: 0.25, duration: 300 })}
              className="px-2 py-1 rounded-lg hover:bg-[#eeedff]/40 font-mono text-[11px] min-w-[52px] text-center"
            >
              {zoomPct}%
            </button>
            <button
              type="button"
              title="放大"
              onClick={() => void zoomIn({ duration: 200 })}
              className="p-1.5 rounded-lg hover:bg-[#eeedff]/40"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <span className={`h-4 w-px mx-0.5 ${isDark ? 'bg-[#31354e]' : 'bg-[#e2e3ec]'}`} />
            <button
              type="button"
              title="居中显示全部素材"
              onClick={() => void fitView({ padding: 0.22, duration: 300 })}
              className="p-1.5 rounded-lg hover:bg-[#eeedff]/40"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title={showEdges ? '隐藏衍生连线' : '显示衍生连线'}
              aria-pressed={showEdges}
              onClick={() => setShowEdges((v) => !v)}
              className="p-1.5 rounded-lg aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/30"
            >
              <GitBranch className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title={showMinimap ? '隐藏小地图' : '显示小地图'}
              aria-pressed={showMinimap}
              onClick={() => setShowMinimap((v) => !v)}
              className="p-1.5 rounded-lg aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/30"
            >
              <MapIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </Panel>
      </ReactFlow>

      {/* Empty Canvas Onboarding Card */}
      {nodes.length === 0 && !inlinePanel && !fullOverlay && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
          <div
            className={`pointer-events-auto max-w-lg w-full backdrop-blur border rounded-3xl p-6 sm:p-8 text-center space-y-5 ${chromeCardCls}`}
          >
            <div
              className={`mx-auto w-12 h-12 rounded-2xl flex items-center justify-center ${
                isDark ? 'bg-[#2b2954] text-[#c7c2ff]' : 'bg-[#eeedff] text-[#554cca]'
              }`}
            >
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                Figma 式无限视觉工坊
              </h1>
              <p className={`text-xs sm:text-sm leading-relaxed ${mutedTextCls}`}>
                单击图片弹出悬浮工具栏（抠图、高清修复、压缩、快捷编辑、AI 衍生），无需跳转弹窗；需要深度合成或展示时，随时进入全屏 PS 编辑器与 3D 样机。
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
                onClick={() => setInlinePanel({ kind: 'ai', mode: 'txt2img', node: null })}
                className="studio-option py-2.5 px-3 rounded-xl font-semibold text-[#5952ce] flex items-center justify-center gap-1.5"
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
                className="studio-option py-2.5 px-3 rounded-xl font-medium flex items-center justify-center gap-1.5"
              >
                <ImagePlus className="w-4 h-4 text-[#5952ce]" />
                载入示例图片
              </button>
            </div>
            <p className={`text-[11px] ${mutedTextCls}`}>
              支持拖放文件到画布 · 支持 <kbd className="px-1.5 py-0.5 rounded border border-current/20">Ctrl+V</kbd> 粘贴 · 右上角可切换深浅主题与画布底色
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

      {/* 3D Mockup Studio Modal (One of the two dedicated full studios) */}
      <StudioModal
        open={fullOverlay?.kind === 'mockup'}
        title="3D 样机展示与宣传片"
        subtitle="将画布图片贴合到 iPhone / Android / iPad / Watch 样机，生成渲染图放回画布"
        onClose={() => setFullOverlay(null)}
      >
        {fullOverlay?.kind === 'mockup' && (
          <Suspense fallback={<div className="py-20 text-center text-xs text-[#676b82]">正在加载 3D 样机引擎…</div>}>
            <MockupStudio
              active
              externalFile={fullOverlay.file ? { file: fullOverlay.file, token: fullOverlay.token } : null}
              onApplyToCanvas={(payload) => void handleApplyFromTool(fullOverlay.nodeId, payload)}
            />
          </Suspense>
        )}
      </StudioModal>

      {/* Fullscreen PS Editor Page (The second dedicated full studio) */}
      {fullOverlay?.kind === 'ps' && (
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
              fullOverlay.files.length > 0
                ? { files: fullOverlay.files, token: fullOverlay.token }
                : null
            }
            canReplaceCanvasNode={Boolean(fullOverlay.nodeId && activeNodeForOverlay)}
            onApplyToCanvas={(payload) => void handleApplyFromTool(fullOverlay.nodeId, payload)}
            onClose={() => setFullOverlay(null)}
            onSendToMockup={(file) =>
              setFullOverlay({ kind: 'mockup', nodeId: fullOverlay.nodeId, file, token: Date.now() })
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
