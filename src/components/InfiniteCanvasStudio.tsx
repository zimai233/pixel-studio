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
  ArrowUpRight,
  Circle,
  FileDown,
  Frame,
  GitBranch,
  Grid2x2,
  Hand,
  ImagePlus,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  Maximize2,
  Minus,
  Moon,
  MousePointer,
  Paintbrush,
  Palette,
  PenTool,
  Plus,
  RotateCcw,
  Settings2,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Type,
  Upload,
} from 'lucide-react';
import { CanvasArtboardNode } from './CanvasArtboardNode';
import { CanvasImageNode } from './CanvasImageNode';
import {
  CanvasInlineToolPanel,
  type InlinePanelState,
  type InlineTargetNode,
} from './CanvasInlineToolPanel';
import { CanvasLayersPanel } from './CanvasLayersPanel';
import { CanvasTextNode } from './CanvasTextNode';
import { CanvasVectorNode } from './CanvasVectorNode';
import { StudioModal } from './StudioModal';
import { requestedDevice } from '../mockup/devices';
import {
  loadAiProviderConfig,
  type AiGenerationMode,
  type AiImageGenerateResult,
  type AiImageProviderConfig,
} from '../services/aiImageGenerator';
import type {
  ArtboardActionKind,
  CanvasActionKind,
  CanvasApplyPayload,
  CanvasArtboardNodeData,
  CanvasImageNodeData,
  CanvasInteractionMode,
  CanvasSourceTag,
  CanvasTextNodeData,
  CanvasVectorNodeData,
  CommonLayerActionKind,
  InlineToolKind,
  NormalizedCropRect,
} from '../types/canvas';
import { exportArtboardToPngFile } from '../utils/artboardExport';
import {
  getNextLayerZIndex,
  reorderLayerZIndex,
  type LayerOrderMove,
} from '../utils/canvasLayers';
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
import { cropImageFileNormalized } from '../utils/quickImageOps';

const MockupStudio = lazy(() =>
  import('./MockupStudio').then((m) => ({ default: m.MockupStudio }))
);
const PsEditorStudio = lazy(() =>
  import('./PsEditorStudio').then((m) => ({ default: m.PsEditorStudio }))
);

type ImageCanvasNode = Node<CanvasImageNodeData, 'imageNode'>;
type ArtboardCanvasNode = Node<CanvasArtboardNodeData, 'artboardNode'>;
type VectorCanvasNode = Node<CanvasVectorNodeData, 'vectorNode'>;
type TextCanvasNode = Node<CanvasTextNodeData, 'textNode'>;
type CanvasNode = ImageCanvasNode | ArtboardCanvasNode | VectorCanvasNode | TextCanvasNode;

type FullOverlay =
  | { kind: 'mockup'; nodeId: string | null; file: File | null; token: number }
  | { kind: 'ps'; nodeId: string | null; nodeIds: string[]; files: File[]; token: number }
  | null;

interface DrawDraft {
  mode: Exclude<CanvasInteractionMode, 'select' | 'pan' | 'text'>;
  startScreen: { x: number; y: number };
  currentScreen: { x: number; y: number };
  screenPoints: Array<{ x: number; y: number }>;
}

const ARTBOARD_PRESETS = [
  { label: '1:1 社交方图', width: 720, height: 720 },
  { label: '16:9 宽屏海报', width: 960, height: 540 },
  { label: '9:16 手机竖屏', width: 480, height: 854 },
  { label: '4:3 标准画板', width: 800, height: 600 },
];

const nodeTypes: NodeTypes = {
  imageNode: CanvasImageNode,
  artboardNode: CanvasArtboardNode,
  vectorNode: CanvasVectorNode,
  textNode: CanvasTextNode,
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
    makeCard('studio-hero.png', ['#635bdf', '#ec4899'], 'Pixel Studio', '无限画布 · 画板 / 图层 / 裁切 / 矢量', 960, 720),
    makeCard('product-card.png', ['#0ea5e9', '#6366f1'], 'PS + 3D 样机', '透明图直接显示 · 支持悬浮工具栏', 760, 960),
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

function toInlineTarget(node: ImageCanvasNode): InlineTargetNode {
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
  const [showArtboardMenu, setShowArtboardMenu] = useState(false);
  const [showBgPopover, setShowBgPopover] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showEdges, setShowEdges] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);

  const [uiTheme, setUiTheme] = useState<CanvasUiTheme>(() => loadCanvasTheme());
  const [customCanvasBg, setCustomCanvasBg] = useState<string | null>(() => loadCustomCanvasBg());
  const [hexDraft, setHexDraft] = useState<string>(() => loadCustomCanvasBg() ?? DEFAULT_CANVAS_BG.light);

  const [croppingNodeId, setCroppingNodeId] = useState<string | null>(null);
  const [drawDraft, setDrawDraft] = useState<DrawDraft | null>(null);
  const [inlinePanel, setInlinePanel] = useState<InlinePanelState | null>(null);
  const [fullOverlay, setFullOverlay] = useState<FullOverlay>(initialFullOverlayFromUrl);
  const [aiConfig, setAiConfig] = useState<AiImageProviderConfig>(() => loadAiProviderConfig());
  const [toast, setToast] = useState<string | null>(null);

  const nodesRef = useRef<CanvasNode[]>([]);
  nodesRef.current = nodes;
  const toastTimerRef = useRef<number | null>(null);
  const createdUrlsRef = useRef<Set<string>>(new Set());

  const imageActionRef = useRef<(nodeId: string, action: CanvasActionKind) => void>(() => {});
  const cropConfirmRef = useRef<(nodeId: string, rect: NormalizedCropRect) => void>(() => {});
  const artboardActionRef = useRef<(nodeId: string, action: ArtboardActionKind) => void>(() => {});
  const commonLayerActionRef = useRef<(nodeId: string, action: CommonLayerActionKind) => void>(() => {});
  const nodeDataPatchRef = useRef<(nodeId: string, patch: Record<string, unknown>) => void>(() => {});

  const isDark = uiTheme === 'dark';
  const effectiveCanvasBg = customCanvasBg ?? DEFAULT_CANVAS_BG[uiTheme];
  const dotColor = useMemo(() => computeDotColorForBg(effectiveCanvasBg), [effectiveCanvasBg]);
  const isDrawingMode = interactionMode !== 'select' && interactionMode !== 'pan';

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
  const selectedImageNodes = useMemo(
    () => selectedNodes.filter((n): n is ImageCanvasNode => n.type === 'imageNode'),
    [selectedNodes]
  );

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

  // Sync UI theme, active inline tool, and cropping flag onto node data
  useEffect(() => {
    setNodes((prev) => {
      let changed = false;
      const next = prev.map((n) => {
        if (n.type === 'imageNode') {
          const expectedTool = activeNodeToolInfo.nodeId === n.id ? activeNodeToolInfo.tool : null;
          const expectedCrop = croppingNodeId === n.id;
          if (
            n.data.uiTheme === uiTheme &&
            (n.data.activeInlineTool ?? null) === expectedTool &&
            Boolean(n.data.isCropping) === expectedCrop
          ) {
            return n;
          }
          changed = true;
          return {
            ...n,
            draggable: expectedCrop ? false : !n.data.locked,
            data: {
              ...n.data,
              uiTheme,
              activeInlineTool: expectedTool,
              isCropping: expectedCrop,
            },
          } as ImageCanvasNode;
        }
        if (n.data.uiTheme === uiTheme) return n;
        changed = true;
        return {
          ...n,
          data: { ...n.data, uiTheme },
        } as CanvasNode;
      });
      return changed ? next : prev;
    });
  }, [uiTheme, activeNodeToolInfo, croppingNodeId, setNodes]);

  // Close node-bound inline panel or crop mode when selection leaves that node
  useEffect(() => {
    if (croppingNodeId && !selectedNodes.some((n) => n.id === croppingNodeId)) {
      setCroppingNodeId(null);
    }
    if (!inlinePanel) return;
    if (inlinePanel.kind === 'matting' || inlinePanel.kind === 'restore' || inlinePanel.kind === 'quick') {
      if (!selectedNodes.some((n) => n.id === inlinePanel.node.id)) {
        setInlinePanel(null);
      }
    }
  }, [selectedNodes, inlinePanel, croppingNodeId]);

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

  const patchNodeData = useCallback(
    (nodeId: string, patch: Record<string, unknown>) => {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === nodeId
            ? ({
                ...n,
                data: { ...n.data, ...patch },
              } as CanvasNode)
            : n
        )
      );
    },
    [setNodes]
  );
  nodeDataPatchRef.current = patchNodeData;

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

      const newNodes: ImageCanvasNode[] = [];
      const newEdges: Edge[] = [];
      const createdAtBase = Date.now();
      let nextZ = getNextLayerZIndex(currentNodes, false);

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
            zIndex: nextZ++,
            selected: i === 0,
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
              isCropping: false,
              onAction: (nid, act) => imageActionRef.current(nid, act),
              onCropConfirm: (nid, rect) => cropConfirmRef.current(nid, rect),
              onCropCancel: () => setCroppingNodeId(null),
            },
          });

          if (sourceNode && sourceNode.type === 'imageNode') {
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
        prev
          .map((n) => ({ ...n, selected: false }))
          .concat(newNodes.map((n) => ({ ...n, selected: newIds.has(n.id) })))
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

  const createArtboardNode = useCallback(
    (bounds: { x: number; y: number; width: number; height: number }, title?: string) => {
      const id = `ab-${crypto.randomUUID().slice(0, 8)}`;
      const count = nodesRef.current.filter((n) => n.type === 'artboardNode').length + 1;
      const node: ArtboardCanvasNode = {
        id,
        type: 'artboardNode',
        position: { x: Math.round(bounds.x), y: Math.round(bounds.y) },
        zIndex: getNextLayerZIndex(nodesRef.current, true),
        selected: true,
        style: { width: Math.round(bounds.width), height: Math.round(bounds.height) },
        data: {
          title: title || `画板 ${count}`,
          backgroundColor: '#ffffff',
          cornerRadius: 0,
          locked: false,
          uiTheme,
          onChange: (nid, patch) => nodeDataPatchRef.current(nid, patch),
          onAction: (nid, act) => artboardActionRef.current(nid, act),
        },
      };
      setNodes((prev): CanvasNode[] => [...prev.map((n) => ({ ...n, selected: false })), node]);
      setInteractionMode('select');
      setShowArtboardMenu(false);
    },
    [setNodes, uiTheme]
  );

  const createTextNode = useCallback(
    (pos: { x: number; y: number }) => {
      const id = `txt-${crypto.randomUUID().slice(0, 8)}`;
      const node: TextCanvasNode = {
        id,
        type: 'textNode',
        position: { x: Math.round(pos.x), y: Math.round(pos.y) },
        zIndex: getNextLayerZIndex(nodesRef.current, false),
        selected: true,
        style: { width: 220, height: 64 },
        data: {
          title: '文字图层',
          text: '双击编辑文字',
          fontSize: 24,
          fontWeight: 'normal',
          color: isDark ? '#eef0ff' : '#202132',
          backgroundColor: 'transparent',
          align: 'left',
          locked: false,
          uiTheme,
          onChange: (nid, patch) => nodeDataPatchRef.current(nid, patch),
          onAction: (nid, act) => commonLayerActionRef.current(nid, act),
        },
      };
      setNodes((prev): CanvasNode[] => [...prev.map((n) => ({ ...n, selected: false })), node]);
      setInteractionMode('select');
    },
    [isDark, setNodes, uiTheme]
  );

  const replaceNodeImage = useCallback(
    async (nodeId: string, payload: CanvasApplyPayload) => {
      try {
        const { width, height, url } = await decodeImageDimensions(payload.file);
        createdUrlsRef.current.add(url);
        const display = computeDisplaySize(width, height, 340, 130);

        setNodes((prev) =>
          prev.map((n) => {
            if (n.id !== nodeId || n.type !== 'imageNode') return n;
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
                isCropping: false,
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
      if (croppingNodeId && idSet.has(croppingNodeId)) setCroppingNodeId(null);
      notify(`已移除 ${ids.length} 个图层`);
    },
    [croppingNodeId, notify, setEdges, setNodes]
  );

  const handleCropConfirm = useCallback(
    async (nodeId: string, rect: NormalizedCropRect) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      if (!target || target.type !== 'imageNode') return;
      try {
        const croppedFile = await cropImageFileNormalized(target.data.file, rect);
        await replaceNodeImage(nodeId, {
          file: croppedFile,
          mode: 'replace',
          tag: '裁切',
          title: target.data.title,
        });
      } catch (err) {
        notify(err instanceof Error ? err.message : '裁切失败');
      } finally {
        setCroppingNodeId(null);
      }
    },
    [notify, replaceNodeImage]
  );
  cropConfirmRef.current = handleCropConfirm;

  const handleToggleLockById = useCallback(
    (nodeId: string) => {
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id !== nodeId) return n;
          const nextLocked = !Boolean(n.data.locked);
          return {
            ...n,
            draggable: !nextLocked,
            data: { ...n.data, locked: nextLocked },
          } as CanvasNode;
        })
      );
    },
    [setNodes]
  );

  const handleReorderLayer = useCallback(
    (nodeId: string, move: LayerOrderMove) => {
      setNodes((prev) => reorderLayerZIndex(prev, nodeId, move));
    },
    [setNodes]
  );

  const handleDuplicateCommonNode = useCallback(
    (nodeId: string) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      if (!target) return;
      if (target.type === 'imageNode') {
        void addFilesToCanvas([target.data.file], {
          tag: target.data.sourceTag,
          titlePrefix: `${target.data.title} 副本`,
          sourceNodeId: target.id,
          edgeLabel: '副本',
        });
        return;
      }
      const id = `${target.type === 'artboardNode' ? 'ab' : target.type === 'textNode' ? 'txt' : 'vec'}-${crypto.randomUUID().slice(0, 8)}`;
      const copy: CanvasNode = {
        ...target,
        id,
        position: { x: target.position.x + 36, y: target.position.y + 36 },
        zIndex: getNextLayerZIndex(nodesRef.current, target.type === 'artboardNode'),
        selected: true,
        data: {
          ...target.data,
          title: `${target.data.title} 副本`,
        },
      } as CanvasNode;
      setNodes((prev): CanvasNode[] => [...prev.map((n) => ({ ...n, selected: false })), copy]);
    },
    [addFilesToCanvas, setNodes]
  );

  const handleCommonLayerAction = useCallback(
    (nodeId: string, action: CommonLayerActionKind) => {
      switch (action) {
        case 'duplicate':
          handleDuplicateCommonNode(nodeId);
          return;
        case 'toggle-lock':
          handleToggleLockById(nodeId);
          return;
        case 'delete':
          deleteNodesByIds([nodeId]);
          return;
        case 'bring-front':
          handleReorderLayer(nodeId, 'top');
          return;
        case 'send-back':
          handleReorderLayer(nodeId, 'bottom');
          return;
      }
    },
    [deleteNodesByIds, handleDuplicateCommonNode, handleReorderLayer, handleToggleLockById]
  );
  commonLayerActionRef.current = handleCommonLayerAction;

  const handleArtboardAction = useCallback(
    async (nodeId: string, action: ArtboardActionKind) => {
      const ab = nodesRef.current.find((n) => n.id === nodeId);
      if (!ab || ab.type !== 'artboardNode') return;

      if (action === 'duplicate') {
        handleDuplicateCommonNode(nodeId);
        return;
      }
      if (action === 'toggle-lock') {
        handleToggleLockById(nodeId);
        return;
      }
      if (action === 'delete') {
        deleteNodesByIds([nodeId]);
        return;
      }

      try {
        const file = await exportArtboardToPngFile(ab, nodesRef.current, 2);
        if (action === 'export-png') {
          const url = URL.createObjectURL(file);
          const a = document.createElement('a');
          a.href = url;
          a.download = file.name;
          a.click();
          URL.revokeObjectURL(url);
          notify('已导出画板高清 PNG');
        } else if (action === 'flatten-to-canvas') {
          await addFilesToCanvas([file], {
            tag: '画板导出',
            titlePrefix: ab.data.title,
            sourceNodeId: ab.id,
          });
        } else if (action === 'send-to-mockup') {
          setFullOverlay({ kind: 'mockup', nodeId: null, file, token: Date.now() });
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : '画板导出失败');
      }
    },
    [addFilesToCanvas, deleteNodesByIds, handleDuplicateCommonNode, handleToggleLockById, notify]
  );
  artboardActionRef.current = (nid, act) => {
    void handleArtboardAction(nid, act);
  };

  const handleImageAction = useCallback(
    (nodeId: string, action: CanvasActionKind) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      if (!target || target.type !== 'imageNode') return;
      const info = toInlineTarget(target);
      const now = Date.now();

      switch (action) {
        case 'crop':
          setInlinePanel(null);
          setCroppingNodeId((prev) => (prev === nodeId ? null : nodeId));
          return;
        case 'matting':
          setCroppingNodeId(null);
          setInlinePanel((prev) =>
            prev?.kind === 'matting' && prev.node.id === nodeId ? null : { kind: 'matting', node: info }
          );
          return;
        case 'restore':
          setCroppingNodeId(null);
          setInlinePanel((prev) =>
            prev?.kind === 'restore' && prev.node.id === nodeId ? null : { kind: 'restore', node: info }
          );
          return;
        case 'compress':
          setCroppingNodeId(null);
          setInlinePanel((prev) =>
            prev?.kind === 'compress' && prev.nodes.length === 1 && prev.nodes[0].id === nodeId
              ? null
              : { kind: 'compress', nodes: [info] }
          );
          return;
        case 'quick':
          setCroppingNodeId(null);
          setInlinePanel((prev) =>
            prev?.kind === 'quick' && prev.node.id === nodeId ? null : { kind: 'quick', node: info }
          );
          return;
        case 'ai-img2img':
          setCroppingNodeId(null);
          setInlinePanel((prev) =>
            prev?.kind === 'ai' && prev.mode === 'img2img' && prev.node?.id === nodeId
              ? null
              : { kind: 'ai', mode: 'img2img', node: info }
          );
          return;
        case 'ps':
          setCroppingNodeId(null);
          setFullOverlay({ kind: 'ps', nodeId, nodeIds: [nodeId], files: [target.data.file], token: now });
          return;
        case 'mockup':
          setCroppingNodeId(null);
          setFullOverlay({ kind: 'mockup', nodeId, file: target.data.file, token: now });
          return;
        case 'duplicate':
          handleDuplicateCommonNode(nodeId);
          return;
        case 'download': {
          const a = document.createElement('a');
          a.href = target.data.url;
          a.download = target.data.file.name || `${target.data.title}.png`;
          a.click();
          return;
        }
        case 'toggle-lock':
          handleToggleLockById(nodeId);
          return;
        case 'delete':
          deleteNodesByIds([nodeId]);
          return;
      }
    },
    [deleteNodesByIds, handleDuplicateCommonNode, handleToggleLockById]
  );
  imageActionRef.current = handleImageAction;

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
    const selected = selectedImageNodes.length === 1 ? selectedImageNodes[0] : null;
    setFullOverlay({
      kind: 'mockup',
      nodeId: selected?.id ?? null,
      file: selected?.data.file ?? null,
      token: Date.now(),
    });
  };

  // --- On-Canvas Drawing Capture Handlers (Artboard, Rect, Ellipse, Arrow, Pen, Text) ---
  const handleDrawPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !isDrawingMode) return;
    e.stopPropagation();
    if (interactionMode === 'text') {
      const flowPt = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      createTextNode(flowPt);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrawDraft({
      mode: interactionMode,
      startScreen: { x: e.clientX, y: e.clientY },
      currentScreen: { x: e.clientX, y: e.clientY },
      screenPoints: [{ x: e.clientX, y: e.clientY }],
    });
  };

  const handleDrawPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawDraft) return;
    setDrawDraft((prev) =>
      prev
        ? {
            ...prev,
            currentScreen: { x: e.clientX, y: e.clientY },
            screenPoints:
              prev.mode === 'pen'
                ? [...prev.screenPoints, { x: e.clientX, y: e.clientY }]
                : prev.screenPoints,
          }
        : null
    );
  };

  const handleDrawPointerUp = () => {
    if (!drawDraft) return;
    const p1 = screenToFlowPosition(drawDraft.startScreen);
    const p2 = screenToFlowPosition(drawDraft.currentScreen);

    if (drawDraft.mode === 'pen') {
      const flowPts = drawDraft.screenPoints.map((pt) => screenToFlowPosition(pt));
      const xs = flowPts.map((p) => p.x);
      const ys = flowPts.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const maxX = Math.max(...xs);
      const maxY = Math.max(...ys);
      const w = Math.max(24, maxX - minX);
      const h = Math.max(24, maxY - minY);
      const normPts =
        flowPts.length >= 2
          ? flowPts.map((p) => ({
              x: ((p.x - minX) / w) * 100,
              y: ((p.y - minY) / h) * 100,
            }))
          : [{ x: 0, y: 50 }, { x: 100, y: 50 }];

      const id = `vec-${crypto.randomUUID().slice(0, 8)}`;
      const node: VectorCanvasNode = {
        id,
        type: 'vectorNode',
        position: { x: Math.round(minX), y: Math.round(minY) },
        zIndex: getNextLayerZIndex(nodesRef.current, false),
        selected: false,
        style: { width: Math.round(w), height: Math.round(h) },
        data: {
          title: '画笔路径',
          shape: 'freehand',
          fill: 'transparent',
          stroke: '#5f56da',
          strokeWidth: 4,
          opacity: 1,
          points: normPts,
          locked: false,
          uiTheme,
          onChange: (nid, patch) => nodeDataPatchRef.current(nid, patch),
          onAction: (nid, act) => commonLayerActionRef.current(nid, act),
        },
      };
      setNodes((prev): CanvasNode[] => [...prev, node]);
      setDrawDraft(null);
      return;
    }

    const dx = Math.abs(p2.x - p1.x);
    const dy = Math.abs(p2.y - p1.y);
    const isClick = dx < 12 && dy < 12;

    if (drawDraft.mode === 'artboard') {
      const bounds = isClick
        ? { x: p1.x - 400, y: p1.y - 300, width: 800, height: 600 }
        : { x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y), width: Math.max(160, dx), height: Math.max(120, dy) };
      createArtboardNode(bounds);
      setDrawDraft(null);
      return;
    }

    if (drawDraft.mode === 'arrow') {
      const minX = isClick ? p1.x : Math.min(p1.x, p2.x);
      const minY = isClick ? p1.y : Math.min(p1.y, p2.y);
      const w = isClick ? 180 : Math.max(32, dx);
      const h = isClick ? 60 : Math.max(32, dy);
      const endPt = isClick ? { x: p1.x + 180, y: p1.y } : p2;
      const startPt = p1;
      const normPts = [
        { x: ((startPt.x - minX) / w) * 100, y: ((startPt.y - minY) / h) * 100 },
        { x: ((endPt.x - minX) / w) * 100, y: ((endPt.y - minY) / h) * 100 },
      ];
      const id = `vec-${crypto.randomUUID().slice(0, 8)}`;
      const node: VectorCanvasNode = {
        id,
        type: 'vectorNode',
        position: { x: Math.round(minX), y: Math.round(minY) },
        zIndex: getNextLayerZIndex(nodesRef.current, false),
        selected: true,
        style: { width: Math.round(w), height: Math.round(h) },
        data: {
          title: '箭头连线',
          shape: 'arrow',
          fill: 'transparent',
          stroke: '#5f56da',
          strokeWidth: 4,
          opacity: 1,
          points: normPts,
          arrowEnd: true,
          locked: false,
          uiTheme,
          onChange: (nid, patch) => nodeDataPatchRef.current(nid, patch),
          onAction: (nid, act) => commonLayerActionRef.current(nid, act),
        },
      };
      setNodes((prev): CanvasNode[] => [...prev.map((n) => ({ ...n, selected: false })), node]);
      setInteractionMode('select');
      setDrawDraft(null);
      return;
    }

    // rect or ellipse
    const bounds = isClick
      ? { x: p1.x - 90, y: p1.y - 60, width: 180, height: 120 }
      : { x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y), width: Math.max(28, dx), height: Math.max(28, dy) };
    const id = `vec-${crypto.randomUUID().slice(0, 8)}`;
    const isEllipse = drawDraft.mode === 'ellipse';
    const node: VectorCanvasNode = {
      id,
      type: 'vectorNode',
      position: { x: Math.round(bounds.x), y: Math.round(bounds.y) },
      zIndex: getNextLayerZIndex(nodesRef.current, false),
      selected: true,
      style: { width: Math.round(bounds.width), height: Math.round(bounds.height) },
      data: {
        title: isEllipse ? '圆形 / 椭圆' : '矩形矢量',
        shape: isEllipse ? 'ellipse' : 'rect',
        fill: 'rgba(95, 86, 218, 0.14)',
        stroke: '#5f56da',
        strokeWidth: 3,
        cornerRadius: isEllipse ? 0 : 8,
        opacity: 1,
        locked: false,
        uiTheme,
        onChange: (nid, patch) => nodeDataPatchRef.current(nid, patch),
        onAction: (nid, act) => commonLayerActionRef.current(nid, act),
      },
    };
    setNodes((prev): CanvasNode[] => [...prev.map((n) => ({ ...n, selected: false })), node]);
    setInteractionMode('select');
    setDrawDraft(null);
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
      if (key === 'escape') {
        setCroppingNodeId(null);
        setShowArtboardMenu(false);
        setShowBgPopover(false);
        setInteractionMode('select');
        return;
      }
      if (e.metaKey || e.ctrlKey) {
        if (key === 'd' && selectedNodes.length === 1) {
          e.preventDefault();
          handleDuplicateCommonNode(selectedNodes[0].id);
        }
        return;
      }
      if (key === 'v') setInteractionMode('select');
      else if (key === 'h') setInteractionMode('pan');
      else if (key === 'f') setInteractionMode('artboard');
      else if (key === 'r') setInteractionMode('rect');
      else if (key === 'o') setInteractionMode('ellipse');
      else if (key === 'l') setInteractionMode('arrow');
      else if (key === 'p') setInteractionMode('pen');
      else if (key === 't') setInteractionMode('text');
      else if (key === 'c' && selectedImageNodes.length === 1) {
        setInlinePanel(null);
        setCroppingNodeId(selectedImageNodes[0].id);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !croppingNodeId) {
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
  }, [
    fullOverlay,
    addFilesToCanvas,
    selectedNodes,
    selectedImageNodes,
    croppingNodeId,
    handleDuplicateCommonNode,
    deleteNodesByIds,
  ]);

  const activeNodeForOverlay = useMemo(() => {
    if (!fullOverlay || !fullOverlay.nodeId) return null;
    return nodes.find((n) => n.id === fullOverlay.nodeId) ?? null;
  }, [fullOverlay, nodes]);

  const chromeCardCls = isDark
    ? 'bg-[#1b1d2b]/95 border-[#31354e] text-[#eef0ff] shadow-[0_8px_28px_-10px_rgba(0,0,0,0.55)] canvas-dark'
    : 'bg-[#ffffff]/95 border-[#e2e3ec] text-[#202132] shadow-[0_6px_24px_-12px_rgba(24,24,42,0.2)]';
  const mutedTextCls = isDark ? 'text-[#9aa0bc]' : 'text-[#676b82]';

  const modeLabels: Partial<Record<CanvasInteractionMode, string>> = {
    artboard: '画板绘制模式：拖拽创建画板，或从左侧选预设尺寸',
    rect: '矩形绘制模式：在画布上拖拽画矩形',
    ellipse: '圆形绘制模式：在画布上拖拽画椭圆/圆形',
    arrow: '箭头绘制模式：拖拽拉出带箭头连线',
    pen: '自由画笔模式：直接手绘涂鸦（可连续画多笔）',
    text: '文字工具：点击画布任意位置添加文字',
  };

  return (
    <div
      style={{ backgroundColor: effectiveCanvasBg }}
      className={`relative w-screen h-screen overflow-hidden transition-colors duration-200 ${
        isDark ? 'text-[#eef0ff]' : 'text-[#202132]'
      }`}
      onDragOver={(e) => e.preventDefault()}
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
        className={uiTheme}
        style={
          {
            backgroundColor: effectiveCanvasBg,
            '--xy-background-color': effectiveCanvasBg,
          } as React.CSSProperties
        }
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onMoveEnd={(_evt, vp) => setZoomPct(Math.round(vp.zoom * 100))}
        onPaneClick={() => {
          setShowBgPopover(false);
          setShowArtboardMenu(false);
          setCroppingNodeId(null);
        }}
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
          bgColor={effectiveCanvasBg}
        />

        {showMinimap && nodes.length > 0 && (
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            className={`!rounded-xl !shadow-md !mb-14 !mr-3 !border ${
              isDark ? '!bg-[#1b1d2b]/92 !border-[#31354e]' : '!bg-[#ffffff]/92 !border-[#e2e3ec]'
            }`}
            nodeColor={(n) => (n.type === 'artboardNode' ? '#94a3b8' : '#635bdf')}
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
                    ? '画板 / 图层 / 裁切 / 矢量画图 · 拖入或粘贴图片即可编辑'
                    : `共 ${nodes.length} 个图层 · 透明图无格子直显 · 选中即编辑`}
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
                      className="w-8 h-8 rounded-lg border border-[#e2e3ec] cursor-pointer p-0 bg-transparent shrink-0"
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
          <div className="relative flex items-start gap-2">
            <div
              className={`flex flex-col gap-1 p-1.5 rounded-2xl backdrop-blur border ${chromeCardCls}`}
            >
              <button
                type="button"
                title="选择与框选 (V)"
                aria-pressed={interactionMode === 'select'}
                onClick={() => {
                  setInteractionMode('select');
                  setShowArtboardMenu(false);
                }}
                className="p-2 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
              >
                <MousePointer className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="抓手拖拽画布 (H)"
                aria-pressed={interactionMode === 'pan'}
                onClick={() => {
                  setInteractionMode('pan');
                  setShowArtboardMenu(false);
                }}
                className="p-2 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
              >
                <Hand className="w-4 h-4" />
              </button>

              <div className={`h-px my-0.5 ${isDark ? 'bg-[#31354e]' : 'bg-[#e2e3ec]'}`} />

              {/* Figma Frame / Artboard & Vector Drawing Tools */}
              <button
                type="button"
                title="画板 / Frame (F)"
                aria-pressed={interactionMode === 'artboard'}
                onClick={() => {
                  setInteractionMode('artboard');
                  setShowArtboardMenu((v) => !v);
                }}
                className="p-2 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
              >
                <Frame className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="矩形矢量 (R)"
                aria-pressed={interactionMode === 'rect'}
                onClick={() => {
                  setInteractionMode('rect');
                  setShowArtboardMenu(false);
                }}
                className="p-2 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
              >
                <Square className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="圆形 / 椭圆矢量 (O)"
                aria-pressed={interactionMode === 'ellipse'}
                onClick={() => {
                  setInteractionMode('ellipse');
                  setShowArtboardMenu(false);
                }}
                className="p-2 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
              >
                <Circle className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="箭头 / 直线 (L)"
                aria-pressed={interactionMode === 'arrow'}
                onClick={() => {
                  setInteractionMode('arrow');
                  setShowArtboardMenu(false);
                }}
                className="p-2 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="自由矢量画笔 (P)"
                aria-pressed={interactionMode === 'pen'}
                onClick={() => {
                  setInteractionMode('pen');
                  setShowArtboardMenu(false);
                }}
                className="p-2 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
              >
                <PenTool className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="文字图层 (T)"
                aria-pressed={interactionMode === 'text'}
                onClick={() => {
                  setInteractionMode('text');
                  setShowArtboardMenu(false);
                }}
                className="p-2 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
              >
                <Type className="w-4 h-4" />
              </button>

              <div className={`h-px my-0.5 ${isDark ? 'bg-[#31354e]' : 'bg-[#e2e3ec]'}`} />

              <label
                title="添加图片到画布"
                className="p-2 rounded-xl hover:bg-[#eeedff]/50 hover:text-[#554cca] flex items-center justify-center"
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
                title="图层管理器"
                aria-pressed={showLayersDrawer}
                onClick={() => setShowLayersDrawer((v) => !v)}
                className="p-2 rounded-xl border border-transparent aria-pressed:bg-[#eeedff] aria-pressed:text-[#554cca] hover:bg-[#eeedff]/40"
              >
                <Layers className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="自动网格整理画布"
                disabled={nodes.length === 0}
                onClick={() => handleArrangeGrid(false)}
                className="p-2 rounded-xl hover:bg-[#eeedff]/50 hover:text-[#554cca]"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            {/* Artboard Quick Presets Popover */}
            {showArtboardMenu && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className={`w-48 p-2.5 rounded-2xl border backdrop-blur-md space-y-1.5 text-xs ${chromeCardCls}`}
              >
                <p className={`text-[11px] font-semibold px-1 ${mutedTextCls}`}>
                  快捷插入画板（或直接拖拽绘制）
                </p>
                {ARTBOARD_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      const center = screenToFlowPosition({
                        x: window.innerWidth * 0.5,
                        y: window.innerHeight * 0.5,
                      });
                      createArtboardNode(
                        {
                          x: center.x - preset.width / 2,
                          y: center.y - preset.height / 2,
                          width: preset.width,
                          height: preset.height,
                        },
                        preset.label
                      );
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-left border transition ${
                      isDark
                        ? 'border-[#31354e] hover:bg-[#2a2e45]'
                        : 'border-[#e2e3ec] hover:bg-[#eeedff]'
                    }`}
                  >
                    <span>{preset.label}</span>
                    <span className={`text-[10px] font-mono ${mutedTextCls}`}>
                      {preset.width}×{preset.height}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </Panel>

        {/* Left Layers Inspector Drawer */}
        {showLayersDrawer && (
          <Panel position="top-left" className="!ml-16 !mt-20">
            <CanvasLayersPanel
              nodes={nodes}
              uiTheme={uiTheme}
              onSelect={(id) => {
                const target = nodesRef.current.find((n) => n.id === id);
                if (!target) return;
                setNodes((prev) => prev.map((n) => ({ ...n, selected: n.id === id })));
                const w = Number(target.style?.width ?? target.width ?? 300);
                const h = Number(target.style?.height ?? target.height ?? 220);
                void setCenter(target.position.x + w / 2, target.position.y + h / 2, {
                  zoom: Math.max(0.75, getZoom()),
                  duration: 300,
                });
              }}
              onReorder={handleReorderLayer}
              onToggleVisibility={(id) =>
                setNodes((prev) =>
                  prev.map((n) => (n.id === id ? { ...n, hidden: !n.hidden } : n))
                )
              }
              onToggleLock={handleToggleLockById}
              onRename={(id, title) => patchNodeData(id, { title })}
              onDelete={(id) => deleteNodesByIds([id])}
              onAddArtboard={() => {
                const center = screenToFlowPosition({
                  x: window.innerWidth * 0.5,
                  y: window.innerHeight * 0.5,
                });
                createArtboardNode({
                  x: center.x - 400,
                  y: center.y - 300,
                  width: 800,
                  height: 600,
                });
              }}
              onAddText={() => {
                const center = screenToFlowPosition({
                  x: window.innerWidth * 0.5,
                  y: window.innerHeight * 0.5,
                });
                createTextNode({ x: center.x - 110, y: center.y - 32 });
              }}
              onClose={() => setShowLayersDrawer(false)}
            />
          </Panel>
        )}

        {/* Active Drawing Mode Hint Pill */}
        {isDrawingMode && (
          <Panel position="top-center" className="!mt-20">
            <div
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full border backdrop-blur text-xs font-medium ${chromeCardCls}`}
            >
              <span className="w-2 h-2 rounded-full bg-[#635bdf] animate-pulse" />
              <span>{modeLabels[interactionMode]}</span>
              <button
                type="button"
                onClick={() => setInteractionMode('select')}
                className="px-2 py-0.5 rounded-md bg-[#eeedff] text-[#554cca] font-semibold"
              >
                完成 (Esc)
              </button>
            </div>
          </Panel>
        )}

        {/* Multi-Selection Batch Bar */}
        {!isDrawingMode && selectedImageNodes.length >= 2 && (
          <Panel position="top-center" className="!mt-20">
            <div
              className={`flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-2xl backdrop-blur border text-xs ${chromeCardCls}`}
            >
              <span
                className={`px-2 py-0.5 rounded-md font-semibold ${
                  isDark ? 'bg-[#2b2954] text-[#c7c2ff]' : 'bg-[#eeedff] text-[#554cca]'
                }`}
              >
                已选 {selectedImageNodes.length} 张图
              </span>
              <button
                type="button"
                onClick={() =>
                  setFullOverlay({
                    kind: 'ps',
                    nodeId: null,
                    nodeIds: selectedImageNodes.map((n) => n.id),
                    files: selectedImageNodes.map((n) => n.data.file),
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
                  setInlinePanel({ kind: 'collage', nodes: selectedImageNodes.map(toInlineTarget) })
                }
                className="studio-option flex items-center gap-1"
              >
                <Grid2x2 className="w-3.5 h-3.5 text-[#5952ce]" />
                多图拼接
              </button>
              <button
                type="button"
                onClick={() =>
                  setInlinePanel({ kind: 'compress', nodes: selectedImageNodes.map(toInlineTarget) })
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

        {/* Non-Blocking Inline Floating Tool Panel */}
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

      {/* Transparent Drawing Capture Overlay (stays below React Flow z-30 panels!) */}
      {isDrawingMode && (
        <div
          onPointerDown={handleDrawPointerDown}
          onPointerMove={handleDrawPointerMove}
          onPointerUp={handleDrawPointerUp}
          onPointerCancel={() => setDrawDraft(null)}
          className="absolute inset-0 z-20 cursor-crosshair touch-none"
        >
          {drawDraft && (
            <svg className="w-full h-full pointer-events-none">
              {drawDraft.mode === 'pen' && drawDraft.screenPoints.length >= 2 && (
                <path
                  d={drawDraft.screenPoints
                    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
                    .join(' ')}
                  fill="none"
                  stroke="#5f56da"
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {(drawDraft.mode === 'rect' || drawDraft.mode === 'artboard') && (
                <rect
                  x={Math.min(drawDraft.startScreen.x, drawDraft.currentScreen.x)}
                  y={Math.min(drawDraft.startScreen.y, drawDraft.currentScreen.y)}
                  width={Math.abs(drawDraft.currentScreen.x - drawDraft.startScreen.x)}
                  height={Math.abs(drawDraft.currentScreen.y - drawDraft.startScreen.y)}
                  fill={
                    drawDraft.mode === 'artboard'
                      ? 'rgba(255,255,255,0.45)'
                      : 'rgba(95, 86, 218, 0.14)'
                  }
                  stroke="#5f56da"
                  strokeWidth={2}
                  strokeDasharray={drawDraft.mode === 'artboard' ? '6 4' : undefined}
                />
              )}
              {drawDraft.mode === 'ellipse' && (
                <ellipse
                  cx={(drawDraft.startScreen.x + drawDraft.currentScreen.x) / 2}
                  cy={(drawDraft.startScreen.y + drawDraft.currentScreen.y) / 2}
                  rx={Math.abs(drawDraft.currentScreen.x - drawDraft.startScreen.x) / 2}
                  ry={Math.abs(drawDraft.currentScreen.y - drawDraft.startScreen.y) / 2}
                  fill="rgba(95, 86, 218, 0.14)"
                  stroke="#5f56da"
                  strokeWidth={2}
                />
              )}
              {drawDraft.mode === 'arrow' && (
                <line
                  x1={drawDraft.startScreen.x}
                  y1={drawDraft.startScreen.y}
                  x2={drawDraft.currentScreen.x}
                  y2={drawDraft.currentScreen.y}
                  stroke="#5f56da"
                  strokeWidth={3}
                  strokeDasharray="6 4"
                />
              )}
            </svg>
          )}
        </div>
      )}

      {/* Empty Canvas Onboarding Card */}
      {nodes.length === 0 && !inlinePanel && !fullOverlay && !isDrawingMode && (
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
                支持画板、图层管理、画布直接裁切、矢量图形/画笔与文字；透明图片直接呈现在画布上，选中即可用悬浮工具栏快速抠图、修复或压缩。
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
                onClick={() => {
                  const center = screenToFlowPosition({
                    x: window.innerWidth * 0.5,
                    y: window.innerHeight * 0.5,
                  });
                  createArtboardNode({
                    x: center.x - 400,
                    y: center.y - 300,
                    width: 800,
                    height: 600,
                  });
                }}
                className="studio-option py-2.5 px-3 rounded-xl font-semibold text-[#5952ce] flex items-center justify-center gap-1.5"
              >
                <Frame className="w-4 h-4" />
                新建画板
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
              快捷键：<kbd className="px-1 rounded border border-current/20">F</kbd> 画板 · <kbd className="px-1 rounded border border-current/20">R/O/L/P/T</kbd> 矢量/画笔/文字 · <kbd className="px-1 rounded border border-current/20">C</kbd> 裁切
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

      {/* 3D Mockup Studio Modal */}
      <StudioModal
        open={fullOverlay?.kind === 'mockup'}
        title="3D 样机展示与宣传片"
        subtitle="将画布图片或画板内容贴合到 iPhone / Android / iPad / Watch 样机，生成渲染图放回画布"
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

      {/* Fullscreen PS Editor Page */}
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
