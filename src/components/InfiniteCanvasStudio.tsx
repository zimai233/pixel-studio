import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Boxes,
  Circle,
  Frame,
  Hand,
  ImagePlus,
  Layers,
  MousePointer2,
  MoveUpRight,
  Palette,
  PanelRightOpen,
  PenTool,
  Smartphone,
  Sparkles,
  Square,
  Type,
  Upload,
} from 'lucide-react';
import { CanvasArtboardNode } from './CanvasArtboardNode';
import { CanvasImageNode } from './CanvasImageNode';
import type { InlinePanelState, InlineTargetNode } from './CanvasInlineToolPanel';
import { CanvasLayersPanel } from './CanvasLayersPanel';
import { CanvasPropertiesPanel } from './CanvasPropertiesPanel';
import { CanvasRulers } from './CanvasRulers';
import { CanvasSettingsMenu } from './CanvasSettingsMenu';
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
  reorderLayerByDrop,
  reorderLayerZIndex,
  type LayerOrderMove,
} from '../utils/canvasLayers';
import {
  computeAlignedPositions,
  computeAutoGridLayout,
  computeDerivedNodePosition,
  computeDisplaySize,
  type AlignDirection,
} from '../utils/canvasLayout';
import {
  DEFAULT_CANVAS_BG,
  computeDotColorForBg,
  loadCanvasTheme,
  loadCustomCanvasBg,
  saveCanvasTheme,
  saveCustomCanvasBg,
  type CanvasUiTheme,
} from '../utils/canvasTheme';
import {draft} from '../utils/canvasDraft';
import {designKit} from '../utils/designKits';
import {useCanvasHistory} from '../utils/useCanvasHistory';
import {moveSession, moveDelta, movingLayers} from '../utils/canvasMove';
import {Undo2,Redo2} from 'lucide-react';
import { type AlignmentGuide } from '../utils/canvasSnap';
import {

  computeFigmaDrawLine,
  computeFigmaDrawRect,
  resolveFigmaOpacityShortcut,
} from '../utils/figmaModifiers';
import { exportStyledImageNode } from '../utils/nodeExport';
import { cropImageFileNormalized } from '../utils/quickImageOps';
import { buildSmoothSvgPath, normalizeFreehandPoints } from '../utils/vectorPath';

const MockupStudio = lazy(() =>
  import('./MockupStudio').then((m) => ({ default: m.MockupStudio }))
);
const PsEditorStudio = lazy(() =>
  import('./PsEditorStudio').then((m) => ({ default: m.PsEditorStudio }))
);
const FigCraftStudio = lazy(() =>
  import('./FigCraftStudio').then((m) => ({ default: m.FigCraftStudio }))
);

type ImageCanvasNode = Node<CanvasImageNodeData, 'imageNode'>;
type ArtboardCanvasNode = Node<CanvasArtboardNodeData, 'artboardNode'>;
type VectorCanvasNode = Node<CanvasVectorNodeData, 'vectorNode'>;
type TextCanvasNode = Node<CanvasTextNodeData, 'textNode'>;
type CanvasNode = ImageCanvasNode | ArtboardCanvasNode | VectorCanvasNode | TextCanvasNode;

type FullOverlay =
  | { kind: 'mockup'; nodeId: string | null; file: File | null; token: number }
  | { kind: 'ps'; nodeId: string | null; nodeIds: string[]; files: File[]; token: number }
  | { kind: 'figcraft'; file: File | null; token: number }
  | null;

interface DrawDraft {
  mode: Exclude<CanvasInteractionMode, 'select' | 'pan' | 'text'>;
  startScreen: { x: number; y: number };
  currentScreen: { x: number; y: number };
  screenPoints: Array<{ x: number; y: number }>;
  startLocal: { x: number; y: number };
  currentLocal: { x: number; y: number };
  localPoints: Array<{ x: number; y: number }>;
  lastClient: { x: number; y: number };
  shiftKey: boolean;
  altKey: boolean;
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
    makeCard('studio-hero.png', ['#0d99ff', '#007be5'], 'Pixel Studio', '左侧图层 · 右侧属性 · 底部常驻工具', 960, 720),
    makeCard('product-card.png', ['#2c2c2c', '#1e1e1e'], '示例卡片', '双击或选中后可直接编辑', 760, 960),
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
  const { screenToFlowPosition, fitView, zoomIn, zoomOut, zoomTo, setCenter, getZoom, getViewport, setViewport } =
    useReactFlow();

  const [leftSidebarOpen, setLeftSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightSidebarOpen, setRightSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const [interactionMode, setInteractionMode] = useState<CanvasInteractionMode>('select');
  const [showArtboardMenu, setShowArtboardMenu] = useState(false);
  const [showDotGrid, setShowDotGrid] = useState(true);
  const [showRulers, setShowRulers] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [showMinimap, setShowMinimap] = useState(false);
  const [showEdges, setShowEdges] = useState(true);
  const [spacePanning, setSpacePanning] = useState(false);
  const [snapGuides, setSnapGuides] = useState<AlignmentGuide[]>([]);
  const [contextMenu, setContextMenu] = useState<{ nodeId: string; x: number; y: number } | null>(null);
  const [zoomPct, setZoomPct] = useState(100);

  const [uiTheme, setUiTheme] = useState<CanvasUiTheme>(() => loadCanvasTheme());
  const [customCanvasBg, setCustomCanvasBg] = useState<string | null>(() => loadCustomCanvasBg());

  const [croppingNodeId, setCroppingNodeId] = useState<string | null>(null);
  const [drawDraft, setDrawDraft] = useState<DrawDraft | null>(null);
  const [penStrokeColor, setPenStrokeColor] = useState('#0d99ff');
  const [penStrokeWidth, setPenStrokeWidth] = useState(4);
  const [penOpacity, setPenOpacity] = useState(1);
  const [inlinePanel, setInlinePanel] = useState<InlinePanelState | null>(null);
  const [fullOverlay, setFullOverlay] = useState<FullOverlay>(initialFullOverlayFromUrl);
  useEffect(()=>{
    if(fullOverlay)return;
    const url=new URL(window.location.href);
    if(url.searchParams.get('tool')==='toolkit')url.searchParams.delete('tool');
    url.searchParams.delete('device');
    url.searchParams.delete('angle');
    window.history.replaceState(null,'',url);
  },[fullOverlay]);
  const [psDraft,setPsDraft]=useState<Extract<FullOverlay,{kind:'ps'}>|null>(null);
  const currentPs=fullOverlay?.kind==='ps'?fullOverlay:psDraft;
  useEffect(()=>{if(fullOverlay?.kind==='ps')setPsDraft(fullOverlay)},[fullOverlay]);
  const [figDraft, setFigDraft] = useState<Extract<FullOverlay, { kind: 'figcraft' }> | null>(null);
  const currentFig = fullOverlay?.kind === 'figcraft' ? fullOverlay : figDraft;
  useEffect(() => { if (fullOverlay?.kind === 'figcraft') setFigDraft(fullOverlay); }, [fullOverlay]);
  const [aiConfig, setAiConfig] = useState<AiImageProviderConfig>(() => loadAiProviderConfig());
  const [toast, setToast] = useState<string | null>(null);

  const nodesRef = useRef<CanvasNode[]>([]);
  nodesRef.current = nodes;
  const clipboardNodesRef = useRef<CanvasNode[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const createdUrlsRef = useRef<Set<string>>(new Set());
  const overlayPanRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);
  const drawDraftRef = useRef<DrawDraft | null>(null);
  drawDraftRef.current = drawDraft;
  const drawSpaceHeldRef = useRef(false);
  const pendingAlt = useRef<CanvasNode[]>([]);
  const dragSessionRef = useRef<ReturnType<typeof moveSession>|null>(null);
  const {travel,canUndo,canRedo}=useCanvasHistory(nodes,edges,setNodes,setEdges);
  const opacityShortcutRef = useRef<{ digit: number | null; ts: number }>({ digit: null, ts: 0 });

  const imageActionRef = useRef<(nodeId: string, action: CanvasActionKind) => void>(() => {});
  const cropConfirmRef = useRef<(nodeId: string, rect: NormalizedCropRect) => void>(() => {});
  const artboardActionRef = useRef<(nodeId: string, action: ArtboardActionKind) => void>(() => {});
  const commonLayerActionRef = useRef<(nodeId: string, action: CommonLayerActionKind) => void>(() => {});
  const nodeDataPatchRef = useRef<(nodeId: string, patch: Record<string, unknown>) => void>(() => {});

  const isDark = uiTheme === 'dark';
  const effectiveCanvasBg = customCanvasBg ?? DEFAULT_CANVAS_BG[uiTheme];
  const dotColor = useMemo(() => computeDotColorForBg(effectiveCanvasBg), [effectiveCanvasBg]);
  const isDrawingMode =
    interactionMode !== 'select' && interactionMode !== 'pan' && (!spacePanning || Boolean(drawDraft));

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

  const saveDraft=useCallback(async()=>{
    if(!nodes.length){notify('先添加图层再保存');return}
    try{
      await draft({nodes,edges,viewport:getViewport()});
      notify('已更新本机草稿，可从「设计」恢复');
    }catch{notify('保存失败，请检查浏览器存储权限和空间')}
  },[nodes,edges,getViewport,notify]);
  const restoreDraft=async()=>{
    try{
      const stored=await draft();
      if(!stored){notify('此浏览器还没有保存的草稿');return}
      const restored=stored.nodes.map(n=>{
        const data={...n.data,uiTheme} as Record<string,unknown>;
        if(n.type==='imageNode'){
          const url=URL.createObjectURL(data.file as File);
          createdUrlsRef.current.add(url);
          Object.assign(data,{url,onAction:imageActionRef.current,onCropConfirm:cropConfirmRef.current,onCropCancel:()=>setCroppingNodeId(null)});
        }else Object.assign(data,{onChange:nodeDataPatchRef.current,onAction:n.type==='artboardNode'?artboardActionRef.current:commonLayerActionRef.current});
        return {...n,data,draggable:!data.locked} as CanvasNode;
      });
      setNodes(restored);setEdges(stored.edges);setInlinePanel(null);setCroppingNodeId(null);
      void setViewport(stored.viewport);
      notify('已恢复本机草稿，可撤销');
    }catch{notify('草稿读取失败')}
  };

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

  const openInlinePanel = useCallback((next: InlinePanelState | null) => {
    setInlinePanel(next);
    if (next) setRightSidebarOpen(true);
  }, []);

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
    notify(next === 'dark' ? '已切换深色主题' : '已切换浅色主题');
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

  const handleUpdateGeometry = useCallback(
    (nodeId: string, patch: { x?: number; y?: number; width?: number; height?: number }) => {
      const frame=nodesRef.current.find(n=>n.id===nodeId&&n.type==='artboardNode');
      const contents=frame?new Set(movingLayers(nodesRef.current,new Set([nodeId])).map(n=>n.id)):null;
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id !== nodeId) {
            if(!frame || !contents?.has(n.id))return n;
            const dx=(patch.x??frame.position.x)-frame.position.x;
            const dy=(patch.y??frame.position.y)-frame.position.y;
            return {...n,position:{x:n.position.x+dx,y:n.position.y+dy}};
          }
          const nextPos = {
            x: patch.x !== undefined ? patch.x : n.position.x,
            y: patch.y !== undefined ? patch.y : n.position.y,
          };
          const nextStyle = {
            ...n.style,
            width: patch.width !== undefined ? patch.width : n.style?.width,
            height: patch.height !== undefined ? patch.height : n.style?.height,
          };
          return {
            ...n,
            position: nextPos,
            style: nextStyle,
          } as CanvasNode;
        })
      );
    },
    [setNodes]
  );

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
              style: { stroke: '#0d99ff', strokeWidth: 1.5, strokeDasharray: '5 4' },
              labelStyle: { fontSize: 10, fill: '#007be5', fontWeight: 600 },
              labelBgStyle: { fill: '#ffffff', fillOpacity: 0.92 },
              markerEnd: { type: MarkerType.ArrowClosed, color: '#0d99ff', width: 14, height: 14 },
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
      if (currentNodes.length === 0 && !options.anchorPoint) {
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
      if(title || nodesRef.current.length===0){
        const available=window.innerWidth-(leftSidebarOpen?268:0)-(rightSidebarOpen?302:0);
        const zoom=Math.min(1,getZoom(),Math.max(160,available-50)/bounds.width,(innerHeight-180)/bounds.height);
        void setCenter(bounds.x+bounds.width/2,bounds.y+bounds.height/2,{zoom:Math.max(.12,zoom)});
      }
    },
    [setNodes, uiTheme,leftSidebarOpen,rightSidebarOpen,getZoom,setCenter]
  );

  const insertDesign=(poster:boolean)=>{
    const kit=designKit(poster);
    const {width,height}=kit;
    const origin=screenToFlowPosition({x:window.innerWidth/2,y:window.innerHeight/2});
    const x=Math.round(nodes.length?Math.max(...nodes.map(n=>n.position.x+Number(n.style?.width??200)))+100:origin.x-width/2);
    const y=Math.round(origin.y-height/2);
    createArtboardNode({x,y,width,height},kit.title);
    const base=getNextLayerZIndex(nodes,false);
    const layers=kit.items.map(({x:left,y:top,w,h,data},i)=>({
      id:crypto.randomUUID(),type:data.shape?'vectorNode':'textNode',position:{x:x+left,y:y+top},
      style:{width:w,height:h},zIndex:base+i,
      data:{...data,uiTheme,locked:false,onChange:(id:string,patch:Record<string,unknown>)=>nodeDataPatchRef.current(id,patch),
        onAction:(id:string,act:CommonLayerActionKind)=>commonLayerActionRef.current(id,act)}
    } as CanvasNode));
    setNodes(prev=>[...prev.map(n=>n.selected&&n.type==='artboardNode'?{...n,data:{...n.data,backgroundColor:kit.background}}:n),...layers]);
    const usable=window.innerWidth-(leftSidebarOpen?270:0)-(rightSidebarOpen?306:0);
    void setCenter(x+width/2,y+height/2,{zoom:Math.min((window.innerHeight-174)/height,Math.max(180,usable-48)/width,1.5),duration:250});
  };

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
          color: isDark ? '#f5f5f5' : '#1e1e1e',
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

  const handleDropReorderLayer = useCallback(
    (sourceId: string, targetId: string, position: 'before' | 'after') => {
      setNodes((prev) => reorderLayerByDrop(prev, sourceId, targetId, position));
    },
    [setNodes]
  );

  const handleDuplicateCommonNode = useCallback(
    (nodeId: string) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      if (!target) return;
      if(target.type==='artboardNode'){
        const all=nodesRef.current;
        const group=movingLayers(all,new Set([target.id]));
        const dx=Number(target.style?.width??800)+80;
        const copies=group.map(n=>({...n,id:crypto.randomUUID(),selected:n.id===target.id,
          position:{x:n.position.x+dx,y:n.position.y},
          data:n.id===target.id?{...n.data,title:n.data.title+' 副本'}:n.data} as CanvasNode));
        setNodes(prev=>[...prev.map(n=>({...n,selected:false})),...copies]);
        void setCenter(target.position.x+dx+Number(target.style?.width??800)/2,target.position.y+Number(target.style?.height??600)/2,{zoom:getZoom(),duration:220});
        return;
      }
      const id = `${target.type === 'textNode' ? 'txt' : target.type==='imageNode'?'img':'vec'}-${crypto.randomUUID().slice(0, 8)}`;
      const copy: CanvasNode = {
        ...target,
        id,
        position: { x: target.position.x + 36, y: target.position.y + 36 },
        zIndex: getNextLayerZIndex(nodesRef.current, false),
        selected: true,
        data: {
          ...target.data,
          title: `${target.data.title} 副本`,
        },
      } as CanvasNode;
      setNodes((prev): CanvasNode[] => [...prev.map((n) => ({ ...n, selected: false })), copy]);
    },
    [addFilesToCanvas, setNodes,setCenter,getZoom]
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
    async (nodeId: string, action: ArtboardActionKind, scale=2) => {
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
        const file = await exportArtboardToPngFile(ab, nodesRef.current, scale);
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
          setFullOverlay({ kind: 'mockup', nodeId: ab.id, file, token: Date.now() });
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
          if (inlinePanel?.kind === 'matting' && inlinePanel.node.id === nodeId) {
            setInlinePanel(null);
          } else {
            openInlinePanel({ kind: 'matting', node: info });
          }
          return;
        case 'restore':
          setCroppingNodeId(null);
          if (inlinePanel?.kind === 'restore' && inlinePanel.node.id === nodeId) {
            setInlinePanel(null);
          } else {
            openInlinePanel({ kind: 'restore', node: info });
          }
          return;
        case 'compress':
          setCroppingNodeId(null);
          if (
            inlinePanel?.kind === 'compress' &&
            inlinePanel.nodes.length === 1 &&
            inlinePanel.nodes[0].id === nodeId
          ) {
            setInlinePanel(null);
          } else {
            openInlinePanel({ kind: 'compress', nodes: [info] });
          }
          return;
        case 'quick':
          setCroppingNodeId(null);
          if (inlinePanel?.kind === 'quick' && inlinePanel.node.id === nodeId) {
            setInlinePanel(null);
          } else {
            openInlinePanel({ kind: 'quick', node: info });
          }
          return;
        case 'ai-img2img':
          setCroppingNodeId(null);
          if (
            inlinePanel?.kind === 'ai' &&
            inlinePanel.mode === 'img2img' &&
            inlinePanel.node?.id === nodeId
          ) {
            setInlinePanel(null);
          } else {
            openInlinePanel({ kind: 'ai', mode: 'img2img', node: info });
          }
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
    [deleteNodesByIds, handleDuplicateCommonNode, handleToggleLockById, inlinePanel, openInlinePanel]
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
      const targets = (onlySelected && selectedNodes.length > 1 ? selectedNodes : nodesRef.current).filter(n=>!n.data.locked && !n.hidden);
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

  const handleAlignSelected = useCallback(
    (direction: AlignDirection) => {
      if (selectedNodes.length < 2) return;
      const layout = computeAlignedPositions(
        selectedNodes.filter(n=>!n.data.locked).map((n) => ({
          id: n.id,
          position: n.position,
          width: Number(n.style?.width ?? n.width ?? 200),
          height: Number(n.style?.height ?? n.height ?? 150),
        })),
        direction
      );
      setNodes((prev) =>
        prev.map((n) => (layout[n.id] ? { ...n, position: layout[n.id] } : n))
      );
    },
    [selectedNodes, setNodes]
  );

  const handleOpenTopMockup = () => {
    if(selectedNodes.length===1 && selectedNodes[0].type==='artboardNode'){
      void handleArtboardAction(selectedNodes[0].id,'send-to-mockup');
      return;
    }
    const selected = selectedImageNodes.length === 1 ? selectedImageNodes[0] : null;
    setFullOverlay({
      kind: 'mockup',
      nodeId: selected?.id ?? null,
      file: selected?.data.file ?? null,
      token: Date.now(),
    });
  };

  const toggleTool = useCallback(
    (tool: CanvasInteractionMode) => {
      setDrawDraft(null);
      if (tool === 'select') {
        setInteractionMode('select');
        setShowArtboardMenu(false);
        return;
      }
      if (tool === 'artboard') {
        setInteractionMode((prev) => {
          const next = prev === 'artboard' ? 'select' : 'artboard';
          setShowArtboardMenu(next === 'artboard');
          return next;
        });
        return;
      }
      setShowArtboardMenu(false);
      setInteractionMode((prev) => (prev === tool ? 'select' : tool));
    },
    []
  );

  // --- On-Canvas Drawing Capture Handlers ---
  const handleDrawPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingMode) return;

    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      overlayPanRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
      return;
    }

    if (e.button !== 0) return;
    e.stopPropagation();
    if (interactionMode === 'text') {
      const flowPt = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      createTextNode(flowPt);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const local = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrawDraft({
      mode: interactionMode,
      startScreen: { x: e.clientX, y: e.clientY },
      currentScreen: { x: e.clientX, y: e.clientY },
      screenPoints: [{ x: e.clientX, y: e.clientY }],
      startLocal: local,
      currentLocal: local,
      localPoints: [local],
      lastClient: { x: e.clientX, y: e.clientY },
      shiftKey: e.shiftKey,
      altKey: e.altKey,
    });
  };

  const handleDrawPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (overlayPanRef.current && overlayPanRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - overlayPanRef.current.lastX;
      const dy = e.clientY - overlayPanRef.current.lastY;
      overlayPanRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
      const vp = getViewport();
      void setViewport({ x: vp.x + dx, y: vp.y + dy, zoom: vp.zoom });
      return;
    }
    if (!drawDraft) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const local = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    setDrawDraft((prev) => {
      if (!prev) return null;
      if (drawSpaceHeldRef.current) {
        const dx = e.clientX - prev.lastClient.x;
        const dy = e.clientY - prev.lastClient.y;
        return {
          ...prev,
          startScreen: { x: prev.startScreen.x + dx, y: prev.startScreen.y + dy },
          currentScreen: { x: prev.currentScreen.x + dx, y: prev.currentScreen.y + dy },
          screenPoints: prev.screenPoints.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })),
          startLocal: { x: prev.startLocal.x + dx, y: prev.startLocal.y + dy },
          currentLocal: { x: prev.currentLocal.x + dx, y: prev.currentLocal.y + dy },
          localPoints: prev.localPoints.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })),
          lastClient: { x: e.clientX, y: e.clientY },
          shiftKey: e.shiftKey,
          altKey: e.altKey,
        };
      }
      let nextScreenPts = prev.screenPoints;
      let nextLocalPts = prev.localPoints;
      if (prev.mode === 'pen') {
        const lastScreen = prev.screenPoints[prev.screenPoints.length - 1];
        if (!lastScreen || Math.hypot(e.clientX - lastScreen.x, e.clientY - lastScreen.y) >= 2) {
          nextScreenPts = [...prev.screenPoints, { x: e.clientX, y: e.clientY }];
          nextLocalPts = [...prev.localPoints, local];
        }
      }
      return {
        ...prev,
        currentScreen: { x: e.clientX, y: e.clientY },
        currentLocal: local,
        screenPoints: nextScreenPts,
        localPoints: nextLocalPts,
        lastClient: { x: e.clientX, y: e.clientY },
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
    });
  };

  const handleDrawPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (overlayPanRef.current && overlayPanRef.current.pointerId === e.pointerId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      overlayPanRef.current = null;
      return;
    }
    if (!drawDraft) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    drawSpaceHeldRef.current = false;

    const p1 = screenToFlowPosition(drawDraft.startScreen);
    const p2 = screenToFlowPosition(drawDraft.currentScreen);

    if (drawDraft.mode === 'pen') {
      const lastScreen = drawDraft.screenPoints[drawDraft.screenPoints.length - 1];
      const finalScreenPts =
        lastScreen &&
        Math.hypot(drawDraft.currentScreen.x - lastScreen.x, drawDraft.currentScreen.y - lastScreen.y) >= 1
          ? [...drawDraft.screenPoints, drawDraft.currentScreen]
          : drawDraft.screenPoints;
      const flowPts = finalScreenPts.map((pt) => screenToFlowPosition(pt));
      const norm = normalizeFreehandPoints(flowPts);

      const id = `vec-${crypto.randomUUID().slice(0, 8)}`;
      const node: VectorCanvasNode = {
        id,
        type: 'vectorNode',
        position: { x: norm.x, y: norm.y },
        zIndex: getNextLayerZIndex(nodesRef.current, false),
        selected: false,
        style: { width: norm.width, height: norm.height },
        data: {
          title: '画笔路径',
          shape: 'freehand',
          fill: 'transparent',
          stroke: penStrokeColor,
          strokeWidth: penStrokeWidth,
          opacity: penOpacity,
          points: norm.points,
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

    const rawDx = Math.abs(p2.x - p1.x);
    const rawDy = Math.abs(p2.y - p1.y);
    const isClick = rawDx < 12 && rawDy < 12;
    const modRect = computeFigmaDrawRect(p1, p2, {
      shiftKey: e.shiftKey || drawDraft.shiftKey,
      altKey: e.altKey || drawDraft.altKey,
    });

    if (drawDraft.mode === 'artboard') {
      const bounds = isClick
        ? { x: p1.x - 400, y: p1.y - 300, width: 800, height: 600 }
        : {
            x: modRect.x,
            y: modRect.y,
            width: Math.max(160, modRect.width),
            height: Math.max(120, modRect.height),
          };
      createArtboardNode(bounds);
      setDrawDraft(null);
      return;
    }

    if (drawDraft.mode === 'arrow') {
      const modLine = computeFigmaDrawLine(p1, p2, {
        shiftKey: e.shiftKey || drawDraft.shiftKey,
        altKey: e.altKey || drawDraft.altKey,
      });
      const startPt = modLine.start;
      const endPt = isClick ? { x: p1.x + 180, y: p1.y } : modLine.end;
      const minX = isClick ? p1.x : Math.min(startPt.x, endPt.x);
      const minY = isClick ? p1.y : Math.min(startPt.y, endPt.y);
      const w = isClick ? 180 : Math.max(32, Math.abs(endPt.x - startPt.x));
      const h = isClick ? 60 : Math.max(32, Math.abs(endPt.y - startPt.y));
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
          stroke: '#0d99ff',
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

    const bounds = isClick
      ? { x: p1.x - 90, y: p1.y - 60, width: 180, height: 120 }
      : {
          x: modRect.x,
          y: modRect.y,
          width: Math.max(28, modRect.width),
          height: Math.max(28, modRect.height),
        };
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
        fill: 'rgba(13, 153, 255, 0.12)',
        stroke: '#0d99ff',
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

  const handleDrawPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    drawSpaceHeldRef.current = false;
    overlayPanRef.current = null;
    setDrawDraft(null);
  };

  const handleDrawWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const vp = getViewport();
    if (e.ctrlKey || e.metaKey) {
      const factor = Math.exp(-e.deltaY * 0.002);
      const nextZoom = Math.min(4, Math.max(0.12, vp.zoom * factor));
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const scale = nextZoom / vp.zoom;
      const nx = mx - (mx - vp.x) * scale;
      const ny = my - (my - vp.y) * scale;
      void setViewport({ x: nx, y: ny, zoom: nextZoom });
      setZoomPct(Math.round(nextZoom * 100));
      return;
    }
    void setViewport({ x: vp.x - e.deltaX, y: vp.y - e.deltaY, zoom: vp.zoom });
  };

  // Global clipboard paste & full Figma keyboard shortcuts
  const cloneNodeWithOffset = useCallback(
    (src: CanvasNode, zBase: number, offset = 28): CanvasNode => {
      const prefix =
        src.type === 'imageNode'
          ? 'img'
          : src.type === 'artboardNode'
            ? 'ab'
            : src.type === 'textNode'
              ? 'txt'
              : 'vec';
      return {
        ...src,
        id: `${prefix}-${crypto.randomUUID().slice(0, 8)}`,
        position: { x: src.position.x + offset, y: src.position.y + offset },
        zIndex: zBase,
        selected: true,
        data: {
          ...src.data,
          title: `${String(src.data.title || '图层')} 副本`,
        },
      } as CanvasNode;
    },
    []
  );

  const handleExportStyledImage = useCallback(
    async (nodeId: string, options: { scale: 1 | 2 | 3; format: 'png' | 'jpeg' | 'webp' }) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      if (!target || target.type !== 'imageNode') return;
      try {
        const file = await exportStyledImageNode(target, options);
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(url);
        notify(`已导出 ${file.name}`);
      } catch (err) {
        notify(err instanceof Error ? err.message : '导出图片失败');
      }
    },
    [notify]
  );

  const handleNodeDragStart = useCallback((evt:MouseEvent|TouchEvent, dragged:Node, group:Node[])=>{
    const all=nodesRef.current;
    const moving=movingLayers(all,new Set([dragged.id,...group.map(n=>n.id)]));
    if(!moving.length)return;
    dragSessionRef.current=moveSession(moving,all);
    pendingAlt.current=evt.altKey?moving:[];
  },[]);

  const commitMove=useCallback((session:ReturnType<typeof moveSession>,done:boolean)=>{
    const {origin,dx,dy}=session;
    setNodes(prev=>prev.map(n=>{
      const start=origin.get(n.id);
      return start?{...n,dragging:!done,position:{x:start.x+dx,y:start.y+dy}}:n;
    }));
  },[setNodes]);

  const handleNodeDrag=useCallback((evt:MouseEvent|TouchEvent,dragged:Node)=>{
    const session=dragSessionRef.current;
    const start=session?.origin.get(dragged.id);
    if(!session||!start)return;
    if(pendingAlt.current.length){
      const copies=pendingAlt.current.map(n=>({...cloneNodeWithOffset(n,n.zIndex??1,0),selected:false,dragging:false,data:n.data} as CanvasNode));
      pendingAlt.current=[];
      setNodes(prev=>[...copies,...prev]);
    }
    setSnapGuides(moveDelta(session,dragged.position.x-start.x,dragged.position.y-start.y,
      evt.shiftKey,snapEnabled&&!evt.ctrlKey&&!evt.metaKey?5/getZoom():0));
    commitMove(session,false);
  },[commitMove,getZoom,snapEnabled,cloneNodeWithOffset,setNodes]);

  const handleNodeDragStop=useCallback(()=>{
    if(dragSessionRef.current)commitMove(dragSessionRef.current,true);
    dragSessionRef.current=null;
    setSnapGuides([]);
  },[commitMove]);

  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable));
    };

    const onPaste = (e: ClipboardEvent) => {
      if (fullOverlay || isEditable(e.target)) return;
      const items = e.clipboardData?.items;
      const files: File[] = [];
      if (items) {
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) files.push(file);
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void addFilesToCanvas(files, { tag: '上传' });
        return;
      }
      if (clipboardNodesRef.current.length > 0) {
        e.preventDefault();
        let nextZ = getNextLayerZIndex(nodesRef.current, false);
        const clones = clipboardNodesRef.current.map((n) => cloneNodeWithOffset(n, n.type==='artboardNode'?0:nextZ++, 32));
        clipboardNodesRef.current = clones;
        setNodes((prev): CanvasNode[] => [
          ...prev.map((n) => ({ ...n, selected: false })),
          ...clones,
        ]);
        notify(`已粘贴 ${clones.length} 个图层`);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (fullOverlay || isEditable(e.target)) return;

      if (drawDraftRef.current) {
        if (e.code === 'Space') {
          e.preventDefault();
          drawSpaceHeldRef.current = true;
          return;
        }
        if (e.key === 'Shift' || e.key === 'Alt') {
          if (e.key === 'Alt') e.preventDefault();
          setDrawDraft((prev) => (prev ? { ...prev, shiftKey: e.shiftKey, altKey: e.altKey } : null));
          return;
        }
      }

      if (e.code === 'Space' && !croppingNodeId) {
        e.preventDefault();
        if (!e.repeat) setSpacePanning(true);
        return;
      }

      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === '\\') {
        e.preventDefault();
        const bothOpen = leftSidebarOpen && rightSidebarOpen;
        setLeftSidebarOpen(!bothOpen);
        setRightSidebarOpen(!bothOpen);
        return;
      }
      if (key === 'escape') {
        setContextMenu(null);
        document.querySelector('.studio-help')?.removeAttribute('open');
        setCroppingNodeId(null);
        setShowArtboardMenu(false);
        setInteractionMode('select');
        return;
      }

      if (e.metaKey || e.ctrlKey) {
        if(key==='s'){e.preventDefault();void saveDraft()} else if(key==='z'||key==='y'){
          e.preventDefault();
          setCroppingNodeId(null);
          setInlinePanel(null);
          travel(e.shiftKey||key==='y');
        } else if (key === 'a') {
          e.preventDefault();
          setNodes((prev) => prev.map((n) => (n.hidden ? n : { ...n, selected: true })));
        } else if (key === 'c' && selectedNodes.length > 0) {
          clipboardNodesRef.current = movingLayers(nodesRef.current,new Set(selectedNodes.map(n=>n.id)));
          notify(`已复制 ${selectedNodes.length} 个图层（Ctrl+V 粘贴）`);
        } else if (key === 'd' && selectedNodes.length > 0) {
          e.preventDefault();
          if (selectedNodes.length === 1) {
            handleDuplicateCommonNode(selectedNodes[0].id);
          } else {
            let nextZ = getNextLayerZIndex(nodesRef.current, false);
            const clones = selectedNodes.map((n) => cloneNodeWithOffset(n, nextZ++, 28));
            setNodes((prev): CanvasNode[] => [
              ...prev.map((n) => ({ ...n, selected: false })),
              ...clones,
            ]);
          }
        } else if (key === '0') {
          e.preventDefault();
          void zoomTo(1, { duration: 200 });
        } else if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          void zoomIn({ duration: 150 });
        } else if (e.key === '-') {
          e.preventDefault();
          void zoomOut({ duration: 150 });
        } else if (e.key === ']' || e.key === '[') {
          e.preventDefault();
          const move: LayerOrderMove = e.key === ']' ? 'top' : 'bottom';
          selectedNodes.forEach((n) => handleReorderLayer(n.id, move));
        } else if (e.shiftKey && key === 'l' && selectedNodes.length > 0) {
          e.preventDefault();
          selectedNodes.forEach((n) => handleToggleLockById(n.id));
        } else if (e.shiftKey && key === 'h' && selectedNodes.length > 0) {
          e.preventDefault();
          const idSet = new Set(selectedNodes.map((n) => n.id));
          setNodes((prev) => prev.map((n) => (idSet.has(n.id) ? { ...n, hidden: !n.hidden } : n)));
        }
        return;
      }

      if (e.altKey && selectedNodes.length >= 2) {
        if (e.code === 'KeyA') {
          e.preventDefault();
          handleAlignSelected('left');
          return;
        }
        if (e.code === 'KeyD') {
          e.preventDefault();
          handleAlignSelected('right');
          return;
        }
        if (e.code === 'KeyH') {
          e.preventDefault();
          handleAlignSelected('center-x');
          return;
        }
        if (e.code === 'KeyW') {
          e.preventDefault();
          handleAlignSelected('top');
          return;
        }
        if (e.code === 'KeyS') {
          e.preventDefault();
          handleAlignSelected('bottom');
          return;
        }
        if (e.code === 'KeyV') {
          e.preventDefault();
          handleAlignSelected('center-y');
          return;
        }
      }

      if (e.shiftKey && (e.code === 'Digit0' || e.key === ')')) {
        e.preventDefault();
        void zoomTo(1, { duration: 200 });
        return;
      }
      if (e.shiftKey && (key === '!' || e.key === '1' || e.code === 'Digit1')) {
        e.preventDefault();
        void fitView({ padding: 0.25, duration: 280 });
        return;
      }
      if (e.shiftKey && (key === '@' || e.key === '2' || e.code === 'Digit2')) {
        if (selectedNodes.length > 0) {
          e.preventDefault();
          void fitView({ nodes: selectedNodes, padding: 0.25, duration: 280 });
        }
        return;
      }
      if (e.shiftKey && key === 'r') {
        e.preventDefault();
        setShowRulers((v) => !v);
        return;
      }
      if (e.shiftKey && key === 'g') {
        e.preventDefault();
        setShowDotGrid((v) => !v);
        return;
      }
      if (e.shiftKey && key === 'h' && selectedImageNodes.length > 0) {
        e.preventDefault();
        selectedImageNodes.forEach((n) => patchNodeData(n.id, { flipH: !n.data.flipH }));
        return;
      }
      if (e.shiftKey && key === 'v' && selectedImageNodes.length > 0) {
        e.preventDefault();
        selectedImageNodes.forEach((n) => patchNodeData(n.id, { flipV: !n.data.flipV }));
        return;
      }

      if (!e.altKey && !e.shiftKey && /^Digit[0-9]$/.test(e.code) && selectedNodes.length > 0 && !croppingNodeId) {
        e.preventDefault();
        const digit = Number(e.code.slice(5));
        const now = performance.now();
        const res = resolveFigmaOpacityShortcut(
          digit,
          opacityShortcutRef.current.digit,
          now - opacityShortcutRef.current.ts
        );
        opacityShortcutRef.current = { digit: res.nextPrevDigit, ts: now };
        selectedNodes.forEach((n) => {
          if (n.type === 'imageNode' || n.type === 'artboardNode' || n.type === 'vectorNode') {
            patchNodeData(n.id, { opacity: res.opacity });
          }
        });
        notify(`不透明度 ${Math.round(res.opacity * 100)}%`);
        return;
      }

      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        void zoomIn({ duration: 150 });
        return;
      }
      if (e.key === '-') {
        e.preventDefault();
        void zoomOut({ duration: 150 });
        return;
      }
      if (e.key === ']' || e.key === '[') {
        if (selectedNodes.length > 0) {
          e.preventDefault();
          const move: LayerOrderMove = e.key === ']' ? 'up' : 'down';
          selectedNodes.forEach((n) => handleReorderLayer(n.id, move));
        }
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        if (selectedNodes.length > 0 && !croppingNodeId) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          const idSet = new Set(movingLayers(nodesRef.current,new Set(selectedNodes.map(n=>n.id))).map(n=>n.id));
          if (idSet.size > 0) {
            setNodes((prev) =>
              prev.map((n) =>
                idSet.has(n.id)
                  ? ({ ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } as CanvasNode)
                  : n
              )
            );
          }
        }
        return;
      }

      if (key === 'v') toggleTool('select');
      else if (key === 'h') toggleTool('pan');
      else if (key === 'f' || key === 'a') toggleTool('artboard');
      else if (key === 'r') toggleTool('rect');
      else if (key === 'o') toggleTool('ellipse');
      else if (key === 'l') toggleTool('arrow');
      else if (key === 'p') toggleTool('pen');
      else if (key === 't') toggleTool('text');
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

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        drawSpaceHeldRef.current = false;
        setSpacePanning(false);
      }
      if (drawDraftRef.current && (e.key === 'Shift' || e.key === 'Alt')) {
        setDrawDraft((prev) => (prev ? { ...prev, shiftKey: e.shiftKey, altKey: e.altKey } : null));
      }
    };
    const onBlur = () => {
      drawSpaceHeldRef.current = false;
      setSpacePanning(false);
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    fullOverlay,saveDraft,travel,
    leftSidebarOpen,
    rightSidebarOpen,
    addFilesToCanvas,
    cloneNodeWithOffset,
    selectedNodes,
    selectedImageNodes,
    croppingNodeId,
    handleDuplicateCommonNode,
    handleAlignSelected,
    handleReorderLayer,
    handleToggleLockById,
    patchNodeData,
    deleteNodesByIds,
    toggleTool,
    setNodes,
    zoomTo,
    zoomIn,
    zoomOut,
    fitView,
    notify,
  ]);

  const activeNodeForOverlay = useMemo(() => {
    if (!fullOverlay || !('nodeId' in fullOverlay) || !fullOverlay.nodeId) return null;
    return nodes.find((n) => n.id === fullOverlay.nodeId) ?? null;
  }, [fullOverlay, nodes]);

  const chromeCardCls = isDark
    ? 'bg-[#2c2c2c]/98 border-[#3e3e3e] text-[#f5f5f5] shadow-[0_6px_24px_rgba(0,0,0,0.48),0_0_0_0.5px_rgba(255,255,255,0.08)] canvas-dark'
    : 'bg-[#ffffff]/98 border-[#e6e6e6] text-[#1e1e1e] shadow-[0_2px_12px_rgba(0,0,0,0.08),0_0_0_0.5px_rgba(0,0,0,0.06)]';
  const mutedTextCls = isDark ? 'text-[#a3a3a3]' : 'text-[#6e6e6e]';

  const settingsMenuNode = (
    <CanvasSettingsMenu
      uiTheme={uiTheme}
      showDotGrid={showDotGrid}
      showRulers={showRulers}
      snapEnabled={snapEnabled}
      showMinimap={showMinimap}
      showEdges={showEdges}
      hasNodes={nodes.length > 0}
      aiConfig={aiConfig}
      onToggleTheme={handleToggleTheme}
      onToggleDotGrid={() => setShowDotGrid((v) => !v)}
      onToggleRulers={() => setShowRulers((v) => !v)}
      onToggleSnap={() => setSnapEnabled((v) => !v)}
      onToggleMinimap={() => setShowMinimap((v) => !v)}
      onToggleEdges={() => setShowEdges((v) => !v)}
      onArrangeGrid={() => handleArrangeGrid(false)}
      onLoadSamples={async () => {
        const samples = await createSampleImageFiles();
        await addFilesToCanvas(samples, { tag: '示例' });
      }}
      onOpenAiSettings={() => openInlinePanel({ kind: 'ai-settings' })}
    />
  );

  const contextNode = contextMenu ? nodes.find((n) => n.id === contextMenu.nodeId) ?? null : null;

  return (
    <div
      style={{ backgroundColor: effectiveCanvasBg }}
      className={`relative w-screen h-screen overflow-hidden transition-colors duration-200 ${
        isDark ? 'text-[#f5f5f5]' : 'text-[#1e1e1e]'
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
        nodes={spacePanning||interactionMode==='pan'?nodes.map(n=>({...n,draggable:false})):nodes}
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
        onNodeDragStart={handleNodeDragStart}
        onNodeDrag={handleNodeDrag}
        onNodeDragStop={handleNodeDragStop}
        onNodeContextMenu={(e, node) => {
          e.preventDefault();
          setNodes((prev) =>
            prev.map((n) => (n.id === node.id ? { ...n, selected: true } : n))
          );
          setContextMenu({ nodeId: node.id, x: e.clientX, y: e.clientY });
        }}
        onMoveEnd={(_evt, vp) => setZoomPct(Math.round(vp.zoom * 100))}
        onPaneClick={() => {
          document.querySelector('.studio-help')?.removeAttribute('open');
          setShowArtboardMenu(false);
          setCroppingNodeId(null);
          setContextMenu(null);
        }}
        panOnDrag={interactionMode === 'pan' || spacePanning ? true : [1, 2]}
        selectionOnDrag={interactionMode === 'select' && !spacePanning}
        elevateNodesOnSelect={false}
        multiSelectionKeyCode="Shift"
        selectionKeyCode={null}
        nodesDraggable={!spacePanning && interactionMode==='select'}
        zoomOnDoubleClick={false}
        nodeDragThreshold={0}
        panOnScroll
        zoomOnScroll={false}
        disableKeyboardA11y
        zoomActivationKeyCode={['Meta','Control']}
        minZoom={0.12}
        maxZoom={4}
        fitViewOptions={{ padding: 0.25 }}
        proOptions={{ hideAttribution: true }}
        deleteKeyCode={null}
      >
        {showDotGrid && (
          <Background
            variant={BackgroundVariant.Dots}
            gap={22}
            size={1.35}
            color={dotColor}
            bgColor={effectiveCanvasBg}
          />
        )}

        {/* Smart Alignment Guides */}
        {snapGuides.length > 0 && (
          <ViewportPortal>
            <svg className="overflow-visible pointer-events-none">
              {snapGuides.map((g, idx) =>
                g.axis === 'x' ? (
                  <line
                    key={`gx-${idx}`}
                    x1={g.pos}
                    y1={g.start}
                    x2={g.pos}
                    y2={g.end}
                    stroke="#f24822"
                    strokeWidth={1 / Math.max(0.15, getZoom())}
                    strokeDasharray={`${4 / Math.max(0.15, getZoom())} ${3 / Math.max(0.15, getZoom())}`}
                  />
                ) : (
                  <line
                    key={`gy-${idx}`}
                    x1={g.start}
                    y1={g.pos}
                    x2={g.end}
                    y2={g.pos}
                    stroke="#f24822"
                    strokeWidth={1 / Math.max(0.15, getZoom())}
                    strokeDasharray={`${4 / Math.max(0.15, getZoom())} ${3 / Math.max(0.15, getZoom())}`}
                  />
                )
              )}
            </svg>
          </ViewportPortal>
        )}

        {/* Figma Coordinate Rulers */}
        {showRulers && <CanvasRulers uiTheme={uiTheme} />}

        {/* Drawing Capture Overlay inside ReactFlow (z-15 sits above nodes/edges z-4 and below Panels z-30) */}
        {isDrawingMode && (
          <div
            onPointerDown={handleDrawPointerDown}
            onPointerMove={handleDrawPointerMove}
            onPointerUp={handleDrawPointerUp}
            onPointerCancel={handleDrawPointerCancel}
            onWheel={handleDrawWheel}
            onContextMenu={(e) => e.preventDefault()}
            className="absolute inset-0 z-[15] cursor-crosshair touch-none"
          >
            {drawDraft && (() => {
              const previewRect = computeFigmaDrawRect(drawDraft.startLocal, drawDraft.currentLocal, {
                shiftKey: drawDraft.shiftKey,
                altKey: drawDraft.altKey,
              });
              const previewLine = computeFigmaDrawLine(drawDraft.startLocal, drawDraft.currentLocal, {
                shiftKey: drawDraft.shiftKey,
                altKey: drawDraft.altKey,
              });
              return (
                <svg className="w-full h-full pointer-events-none">
                  {drawDraft.mode === 'pen' && drawDraft.localPoints.length >= 2 && (
                    <path
                      d={buildSmoothSvgPath(drawDraft.localPoints)}
                      fill="none"
                      stroke={penStrokeColor}
                      strokeWidth={Math.max(1, penStrokeWidth * getZoom())}
                      strokeOpacity={penOpacity}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {(drawDraft.mode === 'rect' || drawDraft.mode === 'artboard') && (
                    <rect
                      x={previewRect.x}
                      y={previewRect.y}
                      width={previewRect.width}
                      height={previewRect.height}
                      fill={
                        drawDraft.mode === 'artboard'
                          ? 'rgba(255,255,255,0.45)'
                          : 'rgba(13, 153, 255, 0.12)'
                      }
                      stroke="#0d99ff"
                      strokeWidth={2}
                      strokeDasharray={drawDraft.mode === 'artboard' ? '6 4' : undefined}
                    />
                  )}
                  {drawDraft.mode === 'ellipse' && (
                    <ellipse
                      cx={previewRect.x + previewRect.width / 2}
                      cy={previewRect.y + previewRect.height / 2}
                      rx={previewRect.width / 2}
                      ry={previewRect.height / 2}
                      fill="rgba(13, 153, 255, 0.12)"
                      stroke="#0d99ff"
                      strokeWidth={2}
                    />
                  )}
                  {drawDraft.mode === 'arrow' && (
                    <line
                      x1={previewLine.start.x}
                      y1={previewLine.start.y}
                      x2={previewLine.end.x}
                      y2={previewLine.end.y}
                      stroke="#0d99ff"
                      strokeWidth={3}
                      strokeDasharray="6 4"
                    />
                  )}
                </svg>
              );
            })()}
          </div>
        )}

        {/* MiniMap positioned cleanly away from Right Inspector & Bottom Toolbar */}
        {showMinimap && nodes.length > 0 && (
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            className={`!rounded-xl !shadow-md !mb-3 !border transition-all ${
              rightSidebarOpen ? '!mr-[296px]' : '!mr-3'
            } ${
              isDark ? '!bg-[#2c2c2c]/95 !border-[#3e3e3e]' : '!bg-[#ffffff]/95 !border-[#e6e6e6]'
            }`}
            nodeColor={(n) => (n.type === 'artboardNode' ? '#8c8c8c' : '#0d99ff')}
            maskColor={isDark ? 'rgba(18, 18, 18, 0.68)' : 'rgba(240, 240, 240, 0.68)'}
          />
        )}

        {/* TOP CENTER ENGINE SWITCHER: AI Canvas | FigCraft (Figma) | PhotoCraft (PS) | 3D Mockup */}
        <Panel position="top-center" className="!m-3 hidden md:block">
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`nodrag nopan flex items-center gap-0.5 p-1 rounded-[12px] backdrop-blur-md border text-[11px] font-medium ${chromeCardCls}`}
          >
            <button
              type="button"
              onClick={() => setFullOverlay(null)}
              className={`px-2.5 py-1 rounded-[8px] transition ${
                !fullOverlay
                  ? 'bg-[#0d99ff] text-white font-semibold'
                  : isDark
                    ? 'text-[#d4d4d4] hover:bg-[#383838]'
                    : 'text-[#444444] hover:bg-[#f0f0f0]'
              }`}
            >
              AI 无限画布
            </button>
            <button
              type="button"
              onClick={() => {
                const selectedImg = selectedNodes.find((n): n is ImageCanvasNode => n.type === 'imageNode');
                setFullOverlay(
                  selectedImg
                    ? { kind: 'figcraft', file: selectedImg.data.file, token: Date.now() }
                    : figDraft ?? { kind: 'figcraft', file: null, token: Date.now() }
                );
              }}
              className={`px-2.5 py-1 rounded-[8px] transition ${
                fullOverlay?.kind === 'figcraft'
                  ? 'bg-[#0d99ff] text-white font-semibold'
                  : isDark
                    ? 'text-[#d4d4d4] hover:bg-[#383838]'
                    : 'text-[#444444] hover:bg-[#f0f0f0]'
              }`}
            >
              FigCraft
            </button>
            <button
              type="button"
              onClick={() => {
                const selectedImgs = selectedNodes.filter((n): n is ImageCanvasNode => n.type === 'imageNode');
                setFullOverlay(
                  selectedImgs.length > 0
                    ? {
                        kind: 'ps',
                        nodeId: selectedImgs[0].id,
                        nodeIds: selectedImgs.map((n) => n.id),
                        files: selectedImgs.map((n) => n.data.file),
                        token: Date.now(),
                      }
                    : psDraft ?? { kind: 'ps', nodeId: null, nodeIds: [], files: [], token: Date.now() }
                );
              }}
              className={`px-2.5 py-1 rounded-[8px] transition ${
                fullOverlay?.kind === 'ps'
                  ? 'bg-[#0d99ff] text-white font-semibold'
                  : isDark
                    ? 'text-[#d4d4d4] hover:bg-[#383838]'
                    : 'text-[#444444] hover:bg-[#f0f0f0]'
              }`}
            >
              PhotoCraft (PS)
            </button>
            <button
              type="button"
              onClick={handleOpenTopMockup}
              className={`px-2.5 py-1 rounded-[8px] transition ${
                fullOverlay?.kind === 'mockup'
                  ? 'bg-[#0d99ff] text-white font-semibold'
                  : isDark
                    ? 'text-[#d4d4d4] hover:bg-[#383838]'
                    : 'text-[#444444] hover:bg-[#f0f0f0]'
              }`}
            >
              3D 样机
            </button>
          </div>
        </Panel>

        {/* LEFT SIDEBAR: Figma Layers Panel */}
        {leftSidebarOpen ? (
          <Panel position="top-left" className="canvas-sidebar !m-0 !top-3 !left-3 !bottom-3 flex">
            <CanvasLayersPanel
              nodes={nodes}
              uiTheme={uiTheme}
              settingsMenu={settingsMenuNode}
              onSelect={(id,mode,range) => {
                setDrawDraft(null);
                setInteractionMode('select');
                const target = nodesRef.current.find((n) => n.id === id);
                if (!target) return;
                setNodes(prev=>prev.map(n=>({...n,selected:range?range.includes(n.id):
                  mode==='toggle'?(n.id===id?!n.selected:n.selected):n.id===id})));
                if(mode!=='focus')return;
                const w = Number(target.style?.width ?? target.width ?? 300);
                const h = Number(target.style?.height ?? target.height ?? 220);
                void setCenter(target.position.x + w / 2, target.position.y + h / 2, {
                  zoom: Math.max(0.75, getZoom()),
                  duration: 300,
                });
              }}
              onDropReorder={handleDropReorderLayer}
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
              onUploadFiles={(files) => {
                setDrawDraft(null);
                setInteractionMode('select');
                void addFilesToCanvas(files, { tag: '上传' });
              }}
              onClose={() => setLeftSidebarOpen(false)}
            />
          </Panel>
        ) : (
          <Panel position="top-left" className="!m-3">
            <div className={`flex items-center gap-1.5 px-2 py-1.5 rounded-[14px] border backdrop-blur text-xs font-semibold ${chromeCardCls}`}>
              <button
                type="button"
                onClick={() => {setLeftSidebarOpen(true);if(innerWidth<800)setRightSidebarOpen(false)}}
                className="flex items-center gap-2"
              >
                <span
                  className={`w-5 h-5 rounded-[6px] flex items-center justify-center shrink-0 ${
                    isDark ? 'bg-[#383838] text-white' : 'bg-[#1e1e1e] text-white'
                  }`}
                >
                  <Boxes className="w-3.5 h-3.5" />
                </span>
                <span className="hidden sm:inline">Pixel Studio</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] flex items-center gap-1 ${
                    isDark ? 'bg-[#1f3952] text-[#7cc4fa]' : 'bg-[#e5f4ff] text-[#007be5]'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  图层 ({nodes.length})
                </span>
              </button>
              {settingsMenuNode}
            </div>
          </Panel>
        )}

        {/* RIGHT SIDEBAR: Figma UI3 Properties Inspector */}
        {rightSidebarOpen ? (
          <Panel position="top-right" className="canvas-sidebar !m-0 !top-3 !right-3 !bottom-3 flex">
            <CanvasPropertiesPanel
              selectedNodes={selectedNodes}
              uiTheme={uiTheme}
              effectiveCanvasBg={effectiveCanvasBg}
              customCanvasBg={customCanvasBg}
              zoomPct={zoomPct}
              aiConfig={aiConfig}
              inlinePanel={inlinePanel}
              interactionMode={interactionMode}
              penStrokeColor={penStrokeColor}
              penStrokeWidth={penStrokeWidth}
              penOpacity={penOpacity}
              onSetPenStrokeColor={setPenStrokeColor}
              onSetPenStrokeWidth={setPenStrokeWidth}
              onSetPenOpacity={setPenOpacity}
              onOpenMockup={handleOpenTopMockup}
              onZoomIn={() => void zoomIn({ duration: 200 })}
              onZoomOut={() => void zoomOut({ duration: 200 })}
              onZoomTo={(z) => void zoomTo(z, { duration: 200 })}
              onFitView={() => void fitView({ padding: 0.25, duration: 300 })}
              onFitSelection={() => {
                if (selectedNodes.length > 0) {
                  void fitView({ nodes: selectedNodes, padding: 0.25, duration: 300 });
                }
              }}
              onSetCustomBg={handleSetCustomBg}
              onArrangeGrid={handleArrangeGrid}
              onUpdateGeometry={handleUpdateGeometry}
              onPatchNodeData={patchNodeData}
              onToggleLock={handleToggleLockById}
              onDuplicate={handleDuplicateCommonNode}
              onDelete={deleteNodesByIds}
              onAlignSelected={handleAlignSelected}
              onArtboardAction={(nid, act, scale) => void handleArtboardAction(nid, act, scale)}
              onImageAction={handleImageAction}
              onExportStyledImage={(nid, opts) => void handleExportStyledImage(nid, opts)}
              onOpenPsBatch={(files) =>
                setFullOverlay({
                  kind: 'ps',
                  nodeId: null,
                  nodeIds: selectedImageNodes.map((n) => n.id),
                  files,
                  token: Date.now(),
                })
              }
              onOpenCollage={(targets) => openInlinePanel({ kind: 'collage', nodes: targets })}
              onOpenCompressBatch={(targets) => openInlinePanel({ kind: 'compress', nodes: targets })}
              onSaveAiConfig={(next) => {
                setAiConfig(next);
                notify(`已切换生图接口：${next.provider}`);
              }}
              onSwitchInlinePanel={setInlinePanel}
              onApplyToCanvas={(sourceId, payload) => void handleApplyFromTool(sourceId, payload)}
              onAiGenerated={(res, meta, sourceId) => void handleAiGenerated(res, meta, sourceId)}
              onCollapse={() => setRightSidebarOpen(false)}
            />
          </Panel>
        ) : (
          <Panel position="top-right" className="!m-3">
            <div className={`flex items-center gap-1.5 p-1.5 rounded-[14px] border backdrop-blur text-xs ${chromeCardCls}`}>
              <button
                type="button"
                onClick={handleOpenTopMockup}
                className="px-2.5 py-1 rounded-lg bg-[#0d99ff] hover:bg-[#007be5] text-white font-semibold flex items-center gap-1"
              >
                <Smartphone className="w-3.5 h-3.5" />
                3D 样机
              </button>
              <button
                type="button"
                onClick={() => {setRightSidebarOpen(true);if(innerWidth<800)setLeftSidebarOpen(false)}}
                className="studio-option flex items-center gap-1"
              >
                <PanelRightOpen className="w-3.5 h-3.5 text-[#0d99ff]" />
                属性
              </button>
            </div>
          </Panel>
        )}

        {/* BOTTOM CENTER PERSISTENT FIGMA UI3 TOOLBAR */}
        <Panel position="top-center" className="canvas-history !mt-3">
          <div className={`flex gap-1 items-center p-1 rounded-xl border ${chromeCardCls}`}>
            <details className="studio-help">
              <summary>设计</summary>
              <div className={`absolute left-0 top-full mt-2 w-56 border rounded-xl p-3 ${chromeCardCls}`} onClick={e=>{if(e.target instanceof HTMLButtonElement)e.currentTarget.parentElement?.removeAttribute('open')}}>
                <button onClick={()=>void saveDraft()}>保存本机草稿　Ctrl S</button>
                <button onClick={()=>void restoreDraft()}>恢复本机草稿</button>
                <hr className="my-2 opacity-20"/>
                <button onClick={()=>insertDesign(false)}>插入移动端 UI</button>
                <button onClick={()=>insertDesign(true)}>插入展览海报</button>
                <hr className="my-2 opacity-20"/>
                {['空格拖动　平移画布','Ctrl / ⌘ + 滚轮　缩放','Shift + 点击　多选','Shift + 拖动　锁定方向','Alt + 拖动　复制','Ctrl / ⌘ + 拖动　临时关闭吸附','Shift + 1　查看全部','Shift + 2　聚焦所选'].map(t=><p key={t}>{t}</p>)}
              </div>
            </details>
            <button className="p-2 rounded-lg hover:bg-black/5" disabled={!canUndo} title="撤销 (Ctrl Z)" onClick={()=>travel()}><Undo2 size={15}/></button>
            <button className="p-2 rounded-lg hover:bg-black/5" disabled={!canRedo} title="重做 (Ctrl Shift Z)" onClick={()=>travel(true)}><Redo2 size={15}/></button>
          </div>
        </Panel>
        <Panel position="bottom-center" className="canvas-tools !mb-3">
          <div className="relative flex flex-col items-center">
            {showArtboardMenu && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className={`mb-2.5 w-60 p-2 rounded-[14px] border backdrop-blur-md space-y-1 text-xs ${chromeCardCls}`}
              >
                <p className={`text-[11px] font-semibold px-1 ${mutedTextCls}`}>
                  画板预设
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
                        ? 'border-[#3e3e3e] hover:bg-[#383838]'
                        : 'border-[#e6e6e6] hover:bg-[#e5f4ff]'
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

            <div
              onPointerDown={(e) => e.stopPropagation()}
              className={`nodrag nopan flex flex-wrap items-center justify-center gap-1 p-1.5 rounded-[14px] backdrop-blur-md border text-xs ${chromeCardCls}`}
            >
              <button
                type="button"
                title="选择与框选 (V)"
                aria-pressed={interactionMode === 'select'}
                onClick={() => toggleTool('select')}
                className={`figma-tool-btn p-2 rounded-lg border border-transparent ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <MousePointer2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="抓手平移画布 (H)"
                aria-pressed={interactionMode === 'pan'}
                onClick={() => toggleTool('pan')}
                className={`figma-tool-btn p-2 rounded-lg border border-transparent ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <Hand className="w-4 h-4" />
              </button>

              <span className={`h-5 w-px mx-0.5 ${isDark ? 'bg-[#3e3e3e]' : 'bg-[#e6e6e6]'}`} />

              <button
                type="button"
                title="画板 / Frame (F)"
                aria-pressed={interactionMode === 'artboard'}
                onClick={() => toggleTool('artboard')}
                className={`figma-tool-btn p-2 rounded-lg border border-transparent ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <Frame className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="矩形矢量 (R)"
                aria-pressed={interactionMode === 'rect'}
                onClick={() => toggleTool('rect')}
                className={`figma-tool-btn p-2 rounded-lg border border-transparent ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <Square className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="圆形 / 椭圆矢量 (O)"
                aria-pressed={interactionMode === 'ellipse'}
                onClick={() => toggleTool('ellipse')}
                className={`figma-tool-btn p-2 rounded-lg border border-transparent ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <Circle className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="箭头 / 直线 (L)"
                aria-pressed={interactionMode === 'arrow'}
                onClick={() => toggleTool('arrow')}
                className={`figma-tool-btn p-2 rounded-lg border border-transparent ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <MoveUpRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="自由画笔 (P)"
                aria-pressed={interactionMode === 'pen'}
                onClick={() => toggleTool('pen')}
                className={`figma-tool-btn p-2 rounded-lg border border-transparent ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <PenTool className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="文字图层 (T)"
                aria-pressed={interactionMode === 'text'}
                onClick={() => toggleTool('text')}
                className={`figma-tool-btn p-2 rounded-lg border border-transparent ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <Type className="w-4 h-4" />
              </button>

              <span className={`h-5 w-px mx-0.5 ${isDark ? 'bg-[#3e3e3e]' : 'bg-[#e6e6e6]'}`} />

              <label
                title="上传图片到画布"
                className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1 font-medium cursor-pointer ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <ImagePlus className="w-4 h-4 text-[#0d99ff]" />
                <span className="hidden sm:inline">传图</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      setDrawDraft(null);
                      setInteractionMode('select');
                      void addFilesToCanvas(Array.from(e.target.files), { tag: '上传' });
                    }
                    e.currentTarget.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                title="AI 文生图"
                onClick={() => {
                  setDrawDraft(null);
                  setInteractionMode('select');
                  setShowArtboardMenu(false);
                  if (inlinePanel?.kind === 'ai' && inlinePanel.mode === 'txt2img') {
                    setInlinePanel(null);
                  } else {
                    openInlinePanel({ kind: 'ai', mode: 'txt2img', node: null });
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#0d99ff] hover:bg-[#007be5] text-white font-semibold flex items-center gap-1 shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI 生图</span>
              </button>

              <button
                type="button"
                title="FigCraft (Figma 引擎)"
                onClick={() => {
                  setDrawDraft(null);
                  setInteractionMode('select');
                  setShowArtboardMenu(false);
                  const selectedImg = selectedNodes.find((n): n is ImageCanvasNode => n.type === 'imageNode');
                  setFullOverlay(
                    selectedImg
                      ? { kind: 'figcraft', file: selectedImg.data.file, token: Date.now() }
                      : figDraft ?? { kind: 'figcraft', file: null, token: Date.now() }
                  );
                }}
                className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1 font-medium ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <Layers className="w-4 h-4 text-[#0d99ff]" />
                <span className="hidden sm:inline">FigCraft</span>
              </button>

              <button
                type="button"
                title="PhotoCraft (PS 引擎)"
                onClick={() => {
                  setDrawDraft(null);
                  setInteractionMode('select');
                  setShowArtboardMenu(false);
                  setFullOverlay(psDraft ?? { kind: 'ps', nodeId: null, nodeIds: [], files: [], token: Date.now() });
                }}
                className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1 font-medium ${isDark ? 'hover:bg-[#3c3c3c]' : 'hover:bg-[#f0f0f0]'}`}
              >
                <Palette className="w-4 h-4 text-[#0d99ff]" />
                <span className="hidden sm:inline">{psDraft ? '继续 PS' : 'PhotoCraft'}</span>
              </button>
            </div>
          </div>
        </Panel>
      </ReactFlow>

      {/* Empty Canvas Onboarding Card */}
      {nodes.length === 0 && !inlinePanel && !fullOverlay && !isDrawingMode && (
        <div className="canvas-welcome pointer-events-none absolute inset-0 flex items-center justify-center p-4">
          <div
            className={`pointer-events-auto max-w-md w-full backdrop-blur border rounded-2xl p-5 text-center space-y-4 ${chromeCardCls}`}
          >
            <div
              className={`mx-auto w-11 h-11 rounded-xl flex items-center justify-center ${
                isDark ? 'bg-[#1f3952] text-[#7cc4fa]' : 'bg-[#e5f4ff] text-[#007be5]'
              }`}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                Pixel Studio
              </h1>
              <p className={`text-xs leading-relaxed ${mutedTextCls}`}>
                拖入图片、新建画板，或从可编辑模板开始
              </p>
            </div>
            <div className="design-kits">
              <button onClick={()=>insertDesign(false)}><span className="kit-ui"><i>山野漫步</i></span>移动端 UI <small>390 × 844</small></button>
              <button onClick={()=>insertDesign(true)}><span className="kit-poster">Offset<i/></span>展览海报 <small>720 × 960</small></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="btn-tactile-primary py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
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
                className="studio-option py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5"
              >
                <Frame className="w-4 h-4 text-[#0d99ff]" />
                新建画板
              </button>
              <button
                type="button"
                onClick={async () => {
                  const samples = await createSampleImageFiles();
                  await addFilesToCanvas(samples, { tag: '示例' });
                }}
                className="studio-option py-2 px-3 rounded-lg font-medium flex items-center justify-center gap-1.5"
              >
                <ImagePlus className="w-4 h-4 text-[#0d99ff]" />
                示例图片
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Figma Right-Click Node Context Menu */}
      {contextMenu && contextNode && (
        <div
          style={{
            left: Math.min(contextMenu.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 188),
            top: Math.min(contextMenu.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 270),
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className={`fixed z-50 w-44 rounded-xl border p-1 space-y-0.5 text-[11px] backdrop-blur-md ${chromeCardCls}`}
        >
          {(
            [
              { label: '复制图层', hint: 'Ctrl+C', act: () => { clipboardNodesRef.current = [contextNode]; notify('已复制图层'); } },
              { label: '创建副本', hint: 'Ctrl+D', act: () => handleDuplicateCommonNode(contextNode.id) },
              { label: '置于顶层', hint: 'Ctrl+]', act: () => handleReorderLayer(contextNode.id, 'top') },
              { label: '上移一层', hint: ']', act: () => handleReorderLayer(contextNode.id, 'up') },
              { label: '下移一层', hint: '[', act: () => handleReorderLayer(contextNode.id, 'down') },
              { label: '置于底层', hint: 'Ctrl+[', act: () => handleReorderLayer(contextNode.id, 'bottom') },
              { label: contextNode.data.locked ? '解锁图层' : '锁定图层', hint: 'Ctrl+⇧L', act: () => handleToggleLockById(contextNode.id) },
              { label: '隐藏图层', hint: 'Ctrl+⇧H', act: () => setNodes((prev) => prev.map((n) => (n.id === contextNode.id ? { ...n, hidden: true } : n))) },
            ] as const
          ).map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                item.act();
                setContextMenu(null);
              }}
              className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-left transition ${
                isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]'
              }`}
            >
              <span>{item.label}</span>
              <span className={`font-mono text-[10px] ${mutedTextCls}`}>{item.hint}</span>
            </button>
          ))}
          <div className={`my-1 border-t ${isDark ? 'border-[#3c3c3c]' : 'border-[#ebebeb]'}`} />
          <button
            type="button"
            onClick={() => {
              deleteNodesByIds([contextNode.id]);
              setContextMenu(null);
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-rose-500 transition ${
              isDark ? 'hover:bg-[#383838]' : 'hover:bg-[#f0f0f0]'
            }`}
          >
            <span>删除图层</span>
            <span className="font-mono text-[10px]">Del</span>
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-[#1e1e1e]/95 border border-white/10 text-white text-xs font-medium shadow-lg pointer-events-none">
          {toast}
        </div>
      )}

      {/* 3D Mockup Studio Modal */}
      <StudioModal
        open={fullOverlay?.kind === 'mockup'}
        title="3D 样机"
        uiTheme={uiTheme}
        onClose={() => setFullOverlay(null)}
      >
        {fullOverlay?.kind === 'mockup' && (
          <Suspense fallback={<div className="py-20 text-center text-xs text-[#6e6e6e]">正在加载 3D 样机…</div>}>
            <MockupStudio
              active
              uiTheme={uiTheme}
              externalFile={fullOverlay.file ? { file: fullOverlay.file, token: fullOverlay.token } : null}
              onApplyToCanvas={(payload) => void handleApplyFromTool(fullOverlay.nodeId, payload)}
            />
          </Suspense>
        )}
      </StudioModal>

      {/* Fullscreen PS Editor Page */}
      {currentPs && <div hidden={fullOverlay?.kind!=='ps'}>
        <Suspense
          fallback={
            <div
              className={`fixed inset-0 z-50 flex items-center justify-center text-xs ${
                isDark ? 'bg-[#1e1e1e] text-[#a3a3a3]' : 'bg-[#f5f5f5] text-[#6e6e6e]'
              }`}
            >
              正在加载 PS 编辑器…
            </div>
          }
        >
          <PsEditorStudio
            active={fullOverlay?.kind==='ps'}
            uiTheme={uiTheme}
            externalFiles={
              currentPs.files.length > 0
                ? { files: currentPs.files, token: currentPs.token }
                : null
            }
            canReplaceCanvasNode={Boolean(currentPs.nodeId && activeNodeForOverlay)}
            onApplyToCanvas={(payload) => void handleApplyFromTool(currentPs.nodeId, payload)}
            onClose={() => setFullOverlay(null)}
            onSendToFigCraft={(file) =>
              setFullOverlay({ kind: 'figcraft', file, token: Date.now() })
            }
            onSendToMockup={(file) =>
              setFullOverlay({ kind: 'mockup', nodeId: currentPs.nodeId, file, token: Date.now() })
            }
          />
        </Suspense>
      </div>}

      {/* Fullscreen FigCraft (Figma WASM) Workspace */}
      {currentFig && <div hidden={fullOverlay?.kind !== 'figcraft'}>
        <Suspense
          fallback={
            <div
              className={`fixed inset-0 z-40 flex items-center justify-center text-xs ${
                isDark ? 'bg-[#1e1e1e] text-[#a3a3a3]' : 'bg-[#f5f5f5] text-[#6e6e6e]'
              }`}
            >
              正在加载 FigCraft (WASM)…
            </div>
          }
        >
          <FigCraftStudio
            uiTheme={uiTheme}
            incomingFile={
              currentFig.file ? { file: currentFig.file, token: currentFig.token } : null
            }
            onClose={() => setFullOverlay(null)}
            onOpenAiGenerate={() => {
              setFullOverlay(null);
              openInlinePanel({ kind: 'ai', mode: 'txt2img', node: null });
            }}
            onSendToCanvas={(file) => {
              void addFilesToCanvas([file], { tag: 'FigCraft' });
              setFullOverlay(null);
            }}
            onSendToPs={(file) =>
              setFullOverlay({ kind: 'ps', nodeId: null, nodeIds: [], files: [file], token: Date.now() })
            }
            onSendToMockup={(file) =>
              setFullOverlay({ kind: 'mockup', nodeId: null, file: file ?? null, token: Date.now() })
            }
            onSendToMatting={(file) => {
              void decodeImageDimensions(file).then(({ width, height, url }) => {
                createdUrlsRef.current.add(url);
                openInlinePanel({
                  kind: 'matting',
                  node: {
                    id: `fig-${Date.now()}`,
                    title: file.name.replace(/\.[^.]+$/, '') || 'FigCraft 导出',
                    file,
                    url,
                    naturalWidth: width,
                    naturalHeight: height,
                  },
                });
              });
              setFullOverlay(null);
            }}
          />
        </Suspense>
      </div>}
    </div>
  );
};

export const InfiniteCanvasStudio: React.FC = () => (
  <ReactFlowProvider>
    <InfiniteCanvasWorkspace />
  </ReactFlowProvider>
);
