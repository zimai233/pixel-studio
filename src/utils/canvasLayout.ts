export interface Point2D {
  x: number;
  y: number;
}

export interface BoxSize {
  width: number;
  height: number;
}

export interface LayoutNodeInput {
  id: string;
  position: Point2D;
  width: number;
  height: number;
}

/**
 * Computes a comfortable display size on the infinite canvas while preserving natural aspect ratio.
 */
export function computeDisplaySize(
  naturalWidth: number,
  naturalHeight: number,
  maxSide = 360,
  minSide = 120
): BoxSize {
  const safeW = Math.max(1, Number(naturalWidth) || 1);
  const safeH = Math.max(1, Number(naturalHeight) || 1);
  const longest = Math.max(safeW, safeH);
  const shortest = Math.min(safeW, safeH);

  let scale = longest > maxSide ? maxSide / longest : 1;
  if (shortest * scale < minSide) {
    scale = minSide / shortest;
  }
  const scaledW = Math.round(safeW * scale);
  const scaledH = Math.round(safeH * scale);
  // Clamp extreme panoramas so they don't blow up the viewport
  const maxAllowed = maxSide * 2;
  if (Math.max(scaledW, scaledH) > maxAllowed) {
    const clampScale = maxAllowed / Math.max(scaledW, scaledH);
    return {
      width: Math.max(40, Math.round(scaledW * clampScale)),
      height: Math.max(40, Math.round(scaledH * clampScale)),
    };
  }
  return { width: scaledW, height: scaledH };
}

/**
 * Places a newly derived or generated image to the right of its source node,
 * nudging vertically if an existing node already occupies that spot.
 */
export function computeDerivedNodePosition(
  sourcePos: Point2D,
  sourceSize: BoxSize,
  existingPositions: Point2D[],
  gap = 72
): Point2D {
  const candidateX = Math.round(sourcePos.x + sourceSize.width + gap);
  let candidateY = Math.round(sourcePos.y);
  const threshold = 48;

  for (let attempt = 0; attempt < 16; attempt++) {
    const collides = existingPositions.some(
      (p) => Math.abs(p.x - candidateX) < threshold && Math.abs(p.y - candidateY) < threshold
    );
    if (!collides) break;
    candidateY += Math.round(Math.max(140, sourceSize.height * 0.45) + 32);
  }

  return { x: candidateX, y: candidateY };
}

/**
 * Arranges nodes in a clean Figma-style grid layout.
 */
export function computeAutoGridLayout(
  nodes: LayoutNodeInput[],
  options: { columns?: number; gapX?: number; gapY?: number; origin?: Point2D } = {}
): Record<string, Point2D> {
  if (nodes.length === 0) return {};

  const columns = Math.max(1, options.columns ?? Math.min(4, Math.ceil(Math.sqrt(nodes.length))));
  const gapX = options.gapX ?? 56;
  const gapY = options.gapY ?? 64;
  const originX = options.origin?.x ?? Math.min(...nodes.map((n) => n.position.x));
  const originY = options.origin?.y ?? Math.min(...nodes.map((n) => n.position.y));

  // Compute max width per column and max height per row for clean alignment
  const colWidths = new Array<number>(columns).fill(0);
  const rowCount = Math.ceil(nodes.length / columns);
  const rowHeights = new Array<number>(rowCount).fill(0);

  nodes.forEach((node, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    colWidths[col] = Math.max(colWidths[col], node.width);
    rowHeights[row] = Math.max(rowHeights[row], node.height);
  });

  const colOffsets = new Array<number>(columns).fill(originX);
  for (let c = 1; c < columns; c++) {
    colOffsets[c] = colOffsets[c - 1] + colWidths[c - 1] + gapX;
  }

  const rowOffsets = new Array<number>(rowCount).fill(originY);
  for (let r = 1; r < rowCount; r++) {
    rowOffsets[r] = rowOffsets[r - 1] + rowHeights[r - 1] + gapY;
  }

  const result: Record<string, Point2D> = {};
  nodes.forEach((node, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    result[node.id] = {
      x: Math.round(colOffsets[col]),
      y: Math.round(rowOffsets[row]),
    };
  });
  return result;
}

/**
 * Aligns selected nodes in a tidy horizontal row.
 */
export function computeRowAlignLayout(nodes: LayoutNodeInput[], gap = 48): Record<string, Point2D> {
  if (nodes.length === 0) return {};
  const sorted = [...nodes].sort((a, b) => a.position.x - b.position.x);
  const baseY = Math.round(sorted.reduce((sum, n) => sum + n.position.y, 0) / sorted.length);
  let cursorX = Math.round(sorted[0].position.x);

  const result: Record<string, Point2D> = {};
  for (const node of sorted) {
    result[node.id] = { x: cursorX, y: baseY };
    cursorX += Math.round(node.width + gap);
  }
  return result;
}

export type AlignDirection = 'left' | 'center-x' | 'right' | 'top' | 'center-y' | 'bottom' | 'space-x' | 'space-y';

/**
 * Computes Figma-style 6-way alignment positions for multi-selected nodes.
 */
export function computeAlignedPositions(
  nodes: LayoutNodeInput[],
  direction: AlignDirection
): Record<string, Point2D> {
  if (nodes.length < 2) return {};
  if(direction==='space-x'||direction==='space-y'){
    if(nodes.length<3)return {};
    const axis=direction==='space-x'?'x':'y',size=axis==='x'?'width':'height';
    const sorted=[...nodes].sort((a,b)=>a.position[axis]-b.position[axis]);
    const first=sorted[0],last=sorted[sorted.length-1];
    let cursor=first.position[axis];
    const gap=(last.position[axis]+last[size]-cursor-sorted.reduce((sum,n)=>sum+n[size],0))/(sorted.length-1);
    return Object.fromEntries(sorted.map(n=>{
      const pos={...n.position,[axis]:cursor};
      cursor+=n[size]+gap;
      return [n.id,pos];
    }));
  }

  const minX = Math.min(...nodes.map((n) => n.position.x));
  const maxX = Math.max(...nodes.map((n) => n.position.x + n.width));
  const minY = Math.min(...nodes.map((n) => n.position.y));
  const maxY = Math.max(...nodes.map((n) => n.position.y + n.height));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const result: Record<string, Point2D> = {};
  for (const n of nodes) {
    let x = n.position.x;
    let y = n.position.y;
    if (direction === 'left') x = minX;
    else if (direction === 'center-x') x = centerX - n.width / 2;
    else if (direction === 'right') x = maxX - n.width;
    else if (direction === 'top') y = minY;
    else if (direction === 'center-y') y = centerY - n.height / 2;
    else if (direction === 'bottom') y = maxY - n.height;

    result[n.id] = { x: Math.round(x), y: Math.round(y) };
  }
  return result;
}
