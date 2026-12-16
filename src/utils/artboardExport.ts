import type {
  CanvasArtboardNodeData,
  CanvasImageNodeData,
  CanvasTextNodeData,
  CanvasVectorNodeData,
} from '../types/canvas';
import { getNodeZIndex } from './canvasLayers';
import { drawStyledImageOnCanvas } from './nodeExport';
import { decodeFileToImage } from './quickImageOps';
import { drawSmoothFreehandOnCanvas } from './vectorPath';

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExportableCanvasNode {
  id: string;
  type?: string;
  hidden?: boolean;
  zIndex?: number;
  position: { x: number; y: number };
  width?: number;
  height?: number;
  style?: { width?: number | string; height?: number | string };
  data: Record<string, unknown>;
}

export function rectsIntersect(a: RectBox, b: RectBox): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function getNodeRect(node: ExportableCanvasNode): RectBox {
  const w = Number(node.style?.width ?? node.width ?? 200) || 200;
  const h = Number(node.style?.height ?? node.height ?? 150) || 150;
  return {
    x: node.position.x,
    y: node.position.y,
    width: w,
    height: h,
  };
}

export function computeRelativeBounds(childRect: RectBox, artboardRect: RectBox): RectBox {
  return {
    x: childRect.x - artboardRect.x,
    y: childRect.y - artboardRect.y,
    width: childRect.width,
    height: childRect.height,
  };
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number
) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(12, strokeWidth * 3.8);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - len * Math.cos(angle - Math.PI / 6), y2 - len * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - len * Math.cos(angle + Math.PI / 6), y2 - len * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}

export async function exportArtboardToPngFile(
  artboard: ExportableCanvasNode,
  allNodes: ExportableCanvasNode[],
  scale = 2
): Promise<File> {
  const abRect = getNodeRect(artboard);
  const abData = artboard.data as CanvasArtboardNodeData;
  const safeScale = Math.min(3, Math.max(1, scale));
  const outW = Math.max(1, Math.round(abRect.width * safeScale));
  const outH = Math.max(1, Math.round(abRect.height * safeScale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画板导出画布');

  ctx.save();
  ctx.scale(safeScale, safeScale);
  if (abData.opacity !== undefined) {
    ctx.globalAlpha = Math.min(1, Math.max(0, abData.opacity));
  }

  const radius = Math.max(0, Number(abData.cornerRadius) || 0);
  if (radius > 0) {
    ctx.beginPath();
    ctx.roundRect(0, 0, abRect.width, abRect.height, radius);
    ctx.clip();
  }

  if (abData.backgroundColor && abData.backgroundColor !== 'transparent') {
    ctx.fillStyle = abData.backgroundColor;
    ctx.fillRect(0, 0, abRect.width, abRect.height);
  }

  // Render visible layers intersecting artboard from bottom to top
  const children = allNodes
    .filter((n) => n.id !== artboard.id && !n.hidden && n.type !== 'artboardNode')
    .filter((n) => rectsIntersect(getNodeRect(n), abRect))
    .sort((a, b) => getNodeZIndex(a) - getNodeZIndex(b));

  for (const child of children) {
    const rel = computeRelativeBounds(getNodeRect(child), abRect);

    if (child.type === 'imageNode') {
      const imgData = child.data as CanvasImageNodeData;
      try {
        const img = await decodeFileToImage(imgData.file);
        drawStyledImageOnCanvas(ctx, img, rel, imgData);
      } catch {
        // skip unreadable image
      }
    } else if (child.type === 'vectorNode') {
      const vec = child.data as CanvasVectorNodeData;
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, vec.opacity ?? 1));
      const sw = Math.max(0, vec.strokeWidth ?? 3);

      if (vec.shape === 'rect') {
        const r = Math.max(0, vec.cornerRadius ?? 0);
        ctx.beginPath();
        ctx.roundRect(rel.x, rel.y, rel.width, rel.height, r);
        if (vec.fill && vec.fill !== 'transparent') {
          ctx.fillStyle = vec.fill;
          ctx.fill();
        }
        if (vec.stroke && vec.stroke !== 'transparent' && sw > 0) {
          ctx.strokeStyle = vec.stroke;
          ctx.lineWidth = sw;
          ctx.stroke();
        }
      } else if (vec.shape === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(
          rel.x + rel.width / 2,
          rel.y + rel.height / 2,
          Math.max(1, rel.width / 2),
          Math.max(1, rel.height / 2),
          0,
          0,
          Math.PI * 2
        );
        if (vec.fill && vec.fill !== 'transparent') {
          ctx.fillStyle = vec.fill;
          ctx.fill();
        }
        if (vec.stroke && vec.stroke !== 'transparent' && sw > 0) {
          ctx.strokeStyle = vec.stroke;
          ctx.lineWidth = sw;
          ctx.stroke();
        }
      } else if (vec.shape === 'arrow' || vec.shape === 'line') {
        const pts = vec.points && vec.points.length >= 2
          ? vec.points
          : [{ x: 4, y: 50 }, { x: 96, y: 50 }];
        const x1 = rel.x + (pts[0].x / 100) * rel.width;
        const y1 = rel.y + (pts[0].y / 100) * rel.height;
        const x2 = rel.x + (pts[pts.length - 1].x / 100) * rel.width;
        const y2 = rel.y + (pts[pts.length - 1].y / 100) * rel.height;
        const strokeCol = vec.stroke && vec.stroke !== 'transparent' ? vec.stroke : '#0d99ff';
        ctx.strokeStyle = strokeCol;
        ctx.fillStyle = strokeCol;
        ctx.lineWidth = Math.max(1, sw);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        if (vec.arrowEnd !== false && vec.shape === 'arrow') {
          drawArrowHead(ctx, x1, y1, x2, y2, sw);
        }
      } else if (vec.shape === 'freehand' && vec.points && vec.points.length >= 2) {
        const strokeCol = vec.stroke && vec.stroke !== 'transparent' ? vec.stroke : '#0d99ff';
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = Math.max(1, sw);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        drawSmoothFreehandOnCanvas(ctx, vec.points, rel);
        ctx.stroke();
      }
      if (abData.stroke && abData.stroke !== 'transparent' && (abData.strokeWidth ?? 0) > 0) {
    const sw = abData.strokeWidth ?? 1;
    ctx.strokeStyle = abData.stroke;
    ctx.lineWidth = sw;
    ctx.beginPath();
    if (radius > 0) {
      ctx.roundRect(sw / 2, sw / 2, abRect.width - sw, abRect.height - sw, Math.max(0, radius - sw / 2));
    } else {
      ctx.rect(sw / 2, sw / 2, abRect.width - sw, abRect.height - sw);
    }
    ctx.stroke();
  }

  ctx.restore();
    } else if (child.type === 'textNode') {
      const txt = child.data as CanvasTextNodeData;
      ctx.save();
      if (txt.backgroundColor && txt.backgroundColor !== 'transparent') {
        ctx.fillStyle = txt.backgroundColor;
        ctx.beginPath();
        ctx.roundRect(rel.x, rel.y, rel.width, rel.height, 8);
        ctx.fill();
      }
      const fs = Math.max(10, txt.fontSize || 24);
      ctx.font = `${txt.fontWeight === 'bold' ? 'bold ' : ''}${fs}px Inter, "Segoe UI", "Microsoft YaHei", sans-serif`;
      ctx.fillStyle = txt.color || '#1e1e1e';
      ctx.textBaseline = 'top';
      ctx.textAlign = txt.align || 'left';
      const pad = 8;
      const anchorX =
        txt.align === 'center'
          ? rel.x + rel.width / 2
          : txt.align === 'right'
            ? rel.x + rel.width - pad
            : rel.x + pad;
      const lines = (txt.text || '').split(/\r?\n/);
      lines.forEach((line, i) => {
        ctx.fillText(line, anchorX, rel.y + pad + i * (fs * 1.35));
      });
      if (abData.stroke && abData.stroke !== 'transparent' && (abData.strokeWidth ?? 0) > 0) {
    const sw = abData.strokeWidth ?? 1;
    ctx.strokeStyle = abData.stroke;
    ctx.lineWidth = sw;
    ctx.beginPath();
    if (radius > 0) {
      ctx.roundRect(sw / 2, sw / 2, abRect.width - sw, abRect.height - sw, Math.max(0, radius - sw / 2));
    } else {
      ctx.rect(sw / 2, sw / 2, abRect.width - sw, abRect.height - sw);
    }
    ctx.stroke();
  }

  ctx.restore();
    }
  }

  if (abData.stroke && abData.stroke !== 'transparent' && (abData.strokeWidth ?? 0) > 0) {
    const sw = abData.strokeWidth ?? 1;
    ctx.strokeStyle = abData.stroke;
    ctx.lineWidth = sw;
    ctx.beginPath();
    if (radius > 0) {
      ctx.roundRect(sw / 2, sw / 2, abRect.width - sw, abRect.height - sw, Math.max(0, radius - sw / 2));
    } else {
      ctx.rect(sw / 2, sw / 2, abRect.width - sw, abRect.height - sw);
    }
    ctx.stroke();
  }

  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('导出画板 PNG 失败'))), 'image/png');
  });
  const safeName = (abData.title || 'artboard').replace(/[^\w\u4e00-\u9fa5-]+/g, '-');
  return new File([blob], `${safeName}-${Date.now()}.png`, { type: 'image/png' });
}
