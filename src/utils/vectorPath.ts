export interface Point2D {
  x: number;
  y: number;
}

export interface NormalizedFreehandBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  points: Point2D[];
}

function fmt(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Builds a smooth quadratic midpoint Bezier SVG path string for freehand strokes.
 */
export function buildSmoothSvgPath(points: Point2D[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${fmt(p.x)} ${fmt(p.y)} L ${fmt(p.x)} ${fmt(p.y)}`;
  }
  if (points.length === 2) {
    return `M ${fmt(points[0].x)} ${fmt(points[0].y)} L ${fmt(points[1].x)} ${fmt(points[1].y)}`;
  }

  let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    d += ` Q ${fmt(curr.x)} ${fmt(curr.y)} ${fmt(midX)} ${fmt(midY)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${fmt(last.x)} ${fmt(last.y)}`;
  return d;
}

/**
 * Deduplicates near-identical flow points, computes a padded bounding box with
 * centering along any axis clamped to `minSize`, and normalizes points to [0, 100].
 */
export function normalizeFreehandPoints(
  flowPoints: Point2D[],
  minSize = 24,
  padding = 6
): NormalizedFreehandBounds {
  const safePts = flowPoints.length > 0 ? flowPoints : [{ x: 0, y: 0 }];

  const deduped: Point2D[] = [safePts[0]];
  for (let i = 1; i < safePts.length; i++) {
    const prev = deduped[deduped.length - 1];
    const pt = safePts[i];
    const isLast = i === safePts.length - 1;
    if (isLast || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 1.5) {
      deduped.push(pt);
    }
  }

  const strokePts =
    deduped.length === 1
      ? [
          { x: deduped[0].x - 0.5, y: deduped[0].y - 0.5 },
          { x: deduped[0].x + 0.5, y: deduped[0].y + 0.5 },
        ]
      : deduped;

  let rawMinX = Infinity;
  let rawMaxX = -Infinity;
  let rawMinY = Infinity;
  let rawMaxY = -Infinity;
  for (const p of strokePts) {
    if (p.x < rawMinX) rawMinX = p.x;
    if (p.x > rawMaxX) rawMaxX = p.x;
    if (p.y < rawMinY) rawMinY = p.y;
    if (p.y > rawMaxY) rawMaxY = p.y;
  }

  const paddedWidth = rawMaxX - rawMinX + padding * 2;
  const paddedHeight = rawMaxY - rawMinY + padding * 2;
  const width = Math.max(minSize, paddedWidth);
  const height = Math.max(minSize, paddedHeight);

  const centerX = (rawMinX + rawMaxX) / 2;
  const centerY = (rawMinY + rawMaxY) / 2;
  const x = width > paddedWidth ? centerX - width / 2 : rawMinX - padding;
  const y = height > paddedHeight ? centerY - height / 2 : rawMinY - padding;

  const points = strokePts.map((p) => ({
    x: fmt(Math.min(100, Math.max(0, ((p.x - x) / width) * 100))),
    y: fmt(Math.min(100, Math.max(0, ((p.y - y) / height) * 100))),
  }));

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    points,
  };
}

/**
 * Traces a smooth quadratic midpoint curve onto a 2D canvas context from
 * points normalized in [0, 100] mapped into `rel`.
 */
export function drawSmoothFreehandOnCanvas(
  ctx: CanvasRenderingContext2D,
  normalizedPoints: Point2D[],
  rel: { x: number; y: number; width: number; height: number }
): void {
  if (normalizedPoints.length === 0) return;

  const pts = normalizedPoints.map((pt) => ({
    x: rel.x + (pt.x / 100) * rel.width,
    y: rel.y + (pt.y / 100) * rel.height,
  }));

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);

  if (pts.length === 1) {
    ctx.lineTo(pts[0].x, pts[0].y);
    return;
  }
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }

  for (let i = 1; i < pts.length - 1; i++) {
    const curr = pts[i];
    const next = pts[i + 1];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}
