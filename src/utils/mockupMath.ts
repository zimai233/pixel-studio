export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SnapGuides {
  x: number[];
  y: number[];
}

export function computeEffectiveRect(
  imgRect: NormalizedRect,
  imgScale: number,
  imgOffsetX: number,
  imgOffsetY: number
): NormalizedRect {
  const cx = imgRect.x + imgRect.w / 2 + imgOffsetX / 100;
  const cy = imgRect.y + imgRect.h / 2 + imgOffsetY / 100;
  const w = imgRect.w * imgScale;
  const h = imgRect.h * imgScale;
  return {
    x: cx - w / 2,
    y: cy - h / 2,
    w,
    h,
  };
}

export function computePresetRect(
  imgWidth: number,
  imgHeight: number,
  screenAspect: number,
  mode: 'cover' | 'stretch' | 'contain'
): NormalizedRect {
  if (mode === 'stretch') {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  const imgAspect = imgWidth / Math.max(1, imgHeight);
  if (mode === 'cover') {
    if (imgAspect > screenAspect) {
      const w = imgAspect / screenAspect;
      return { x: (1 - w) / 2, y: 0, w, h: 1 };
    }
    const h = screenAspect / imgAspect;
    return { x: 0, y: (1 - h) / 2, w: 1, h };
  }
  // contain
  if (imgAspect > screenAspect) {
    const h = screenAspect / imgAspect;
    return { x: 0, y: (1 - h) / 2, w: 1, h };
  }
  const w = imgAspect / screenAspect;
  return { x: (1 - w) / 2, y: 0, w, h: 1 };
}

function snapAxisMove(
  pos: number,
  size: number,
  tol: number
): { val: number; guides: number[] } {
  if (tol <= 0) return { val: pos, guides: [] };
  const candidates = [
    { delta: 0 - pos },
    { delta: 1 - (pos + size) },
    { delta: 0.5 - (pos + size / 2) },
  ];
  let bestDelta: number | null = null;
  for (const c of candidates) {
    if (
      Math.abs(c.delta) <= tol &&
      (bestDelta === null || Math.abs(c.delta) < Math.abs(bestDelta))
    ) {
      bestDelta = c.delta;
    }
  }
  if (bestDelta === null) return { val: pos, guides: [] };
  const snapped = pos + bestDelta;
  const guides: number[] = [];
  if (Math.abs(snapped) < 1e-4) guides.push(0);
  if (Math.abs(snapped + size - 1) < 1e-4) guides.push(1);
  if (Math.abs(snapped + size / 2 - 0.5) < 1e-4) guides.push(0.5);
  return { val: snapped, guides };
}

function snapEdge(edge: number, tol: number): { val: number; guide: number | null } {
  if (tol <= 0) return { val: edge, guide: null };
  let bestTarget: number | null = null;
  let bestDist = tol;
  for (const t of [0, 0.5, 1]) {
    const d = Math.abs(edge - t);
    if (d <= bestDist) {
      bestDist = d;
      bestTarget = t;
    }
  }
  return bestTarget !== null
    ? { val: bestTarget, guide: bestTarget }
    : { val: edge, guide: null };
}

export function computeSnappedMove(
  origRect: NormalizedRect,
  dx: number,
  dy: number,
  tolX: number,
  tolY: number
): { rect: NormalizedRect; guides: SnapGuides } {
  const sx = snapAxisMove(origRect.x + dx, origRect.w, tolX);
  const sy = snapAxisMove(origRect.y + dy, origRect.h, tolY);
  return {
    rect: { ...origRect, x: sx.val, y: sy.val },
    guides: { x: sx.guides, y: sy.guides },
  };
}

export function computeSnappedResize(
  corner: 'nw' | 'ne' | 'sw' | 'se',
  origRect: NormalizedRect,
  dx: number,
  dy: number,
  tolX: number,
  tolY: number,
  lockedHeightPerWidth: number | null
): { rect: NormalizedRect; guides: SnapGuides } {
  const o = origRect;
  let nx = o.x;
  let ny = o.y;
  let nw = o.w;
  let nh = o.h;
  const guidesX: number[] = [];
  const guidesY: number[] = [];

  if (corner === 'se') {
    const rawW = Math.max(0.1, o.w + dx);
    const sR = snapEdge(o.x + rawW, tolX);
    if (sR.guide !== null && sR.val - o.x >= 0.1) {
      nw = sR.val - o.x;
      guidesX.push(sR.guide);
    } else {
      nw = rawW;
    }
    if (lockedHeightPerWidth !== null) {
      nh = nw * lockedHeightPerWidth;
    } else {
      const rawH = Math.max(0.1, o.h + dy);
      const sB = snapEdge(o.y + rawH, tolY);
      if (sB.guide !== null && sB.val - o.y >= 0.1) {
        nh = sB.val - o.y;
        guidesY.push(sB.guide);
      } else {
        nh = rawH;
      }
    }
  } else if (corner === 'sw') {
    const right = o.x + o.w;
    const rawW = Math.max(0.1, o.w - dx);
    const sL = snapEdge(right - rawW, tolX);
    if (sL.guide !== null && right - sL.val >= 0.1) {
      nx = sL.val;
      nw = right - nx;
      guidesX.push(sL.guide);
    } else {
      nw = rawW;
      nx = right - nw;
    }
    if (lockedHeightPerWidth !== null) {
      nh = nw * lockedHeightPerWidth;
    } else {
      const rawH = Math.max(0.1, o.h + dy);
      const sB = snapEdge(o.y + rawH, tolY);
      if (sB.guide !== null && sB.val - o.y >= 0.1) {
        nh = sB.val - o.y;
        guidesY.push(sB.guide);
      } else {
        nh = rawH;
      }
    }
  } else if (corner === 'ne') {
    const bottom = o.y + o.h;
    const rawW = Math.max(0.1, o.w + dx);
    const sR = snapEdge(o.x + rawW, tolX);
    if (sR.guide !== null && sR.val - o.x >= 0.1) {
      nw = sR.val - o.x;
      guidesX.push(sR.guide);
    } else {
      nw = rawW;
    }
    if (lockedHeightPerWidth !== null) {
      nh = nw * lockedHeightPerWidth;
      ny = bottom - nh;
    } else {
      const rawH = Math.max(0.1, o.h - dy);
      const sT = snapEdge(bottom - rawH, tolY);
      if (sT.guide !== null && bottom - sT.val >= 0.1) {
        ny = sT.val;
        nh = bottom - ny;
        guidesY.push(sT.guide);
      } else {
        nh = rawH;
        ny = bottom - nh;
      }
    }
  } else if (corner === 'nw') {
    const right = o.x + o.w;
    const bottom = o.y + o.h;
    const rawW = Math.max(0.1, o.w - dx);
    const sL = snapEdge(right - rawW, tolX);
    if (sL.guide !== null && right - sL.val >= 0.1) {
      nx = sL.val;
      nw = right - nx;
      guidesX.push(sL.guide);
    } else {
      nw = rawW;
      nx = right - nw;
    }
    if (lockedHeightPerWidth !== null) {
      nh = nw * lockedHeightPerWidth;
      ny = bottom - nh;
    } else {
      const rawH = Math.max(0.1, o.h - dy);
      const sT = snapEdge(bottom - rawH, tolY);
      if (sT.guide !== null && bottom - sT.val >= 0.1) {
        ny = sT.val;
        nh = bottom - ny;
        guidesY.push(sT.guide);
      } else {
        nh = rawH;
        ny = bottom - nh;
      }
    }
  }

  return {
    rect: { x: nx, y: ny, w: nw, h: nh },
    guides: { x: guidesX, y: guidesY },
  };
}
