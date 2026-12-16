export interface SnapBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AlignmentGuide {
  axis: 'x' | 'y';
  pos: number;
  start: number;
  end: number;
}

export interface SmartSnapResult {
  x: number;
  y: number;
  guides: AlignmentGuide[];
}

/**
 * Computes Figma-style smart alignment snapping for a single dragged layer
 * against peer layers on the infinite canvas, returning snapped coordinates
 * and alignment guide line segments.
 */
export function computeSmartSnap(
  dragging: SnapBox,
  others: SnapBox[],
  threshold = 6
): SmartSnapResult {
  const dragLeft = dragging.x;
  const dragCenterX = dragging.x + dragging.width / 2;
  const dragRight = dragging.x + dragging.width;

  const dragTop = dragging.y;
  const dragCenterY = dragging.y + dragging.height / 2;
  const dragBottom = dragging.y + dragging.height;

  let bestDx = Infinity;
  let snapX = dragging.x;
  let matchedXPos: number | null = null;
  let matchedXPeer: SnapBox | null = null;

  let bestDy = Infinity;
  let snapY = dragging.y;
  let matchedYPos: number | null = null;
  let matchedYPeer: SnapBox | null = null;

  for (const peer of others) {
    if (peer.id === dragging.id) continue;

    const peerLeft = peer.x;
    const peerCenterX = peer.x + peer.width / 2;
    const peerRight = peer.x + peer.width;

    const xPairs: Array<[number, number]> = [
      [dragLeft, peerLeft],
      [dragLeft, peerCenterX],
      [dragLeft, peerRight],
      [dragCenterX, peerLeft],
      [dragCenterX, peerCenterX],
      [dragCenterX, peerRight],
      [dragRight, peerLeft],
      [dragRight, peerCenterX],
      [dragRight, peerRight],
    ];

    for (const [dVal, pVal] of xPairs) {
      const delta = pVal - dVal;
      if (Math.abs(delta) <= threshold && Math.abs(delta) < Math.abs(bestDx)) {
        bestDx = delta;
        snapX = dragging.x + delta;
        matchedXPos = pVal;
        matchedXPeer = peer;
      }
    }

    const peerTop = peer.y;
    const peerCenterY = peer.y + peer.height / 2;
    const peerBottom = peer.y + peer.height;

    const yPairs: Array<[number, number]> = [
      [dragTop, peerTop],
      [dragTop, peerCenterY],
      [dragTop, peerBottom],
      [dragCenterY, peerTop],
      [dragCenterY, peerCenterY],
      [dragCenterY, peerBottom],
      [dragBottom, peerTop],
      [dragBottom, peerCenterY],
      [dragBottom, peerBottom],
    ];

    for (const [dVal, pVal] of yPairs) {
      const delta = pVal - dVal;
      if (Math.abs(delta) <= threshold && Math.abs(delta) < Math.abs(bestDy)) {
        bestDy = delta;
        snapY = dragging.y + delta;
        matchedYPos = pVal;
        matchedYPeer = peer;
      }
    }
  }

  const finalX = Number.isFinite(bestDx) ? Math.round(snapX * 10) / 10 : dragging.x;
  const finalY = Number.isFinite(bestDy) ? Math.round(snapY * 10) / 10 : dragging.y;
  const guides: AlignmentGuide[] = [];

  if (matchedXPos !== null && matchedXPeer) {
    guides.push({
      axis: 'x',
      pos: matchedXPos,
      start: Math.min(finalY, matchedXPeer.y) - 12,
      end: Math.max(finalY + dragging.height, matchedXPeer.y + matchedXPeer.height) + 12,
    });
  }

  if (matchedYPos !== null && matchedYPeer) {
    guides.push({
      axis: 'y',
      pos: matchedYPos,
      start: Math.min(finalX, matchedYPeer.x) - 12,
      end: Math.max(finalX + dragging.width, matchedYPeer.x + matchedYPeer.width) + 12,
    });
  }

  return { x: finalX, y: finalY, guides };
}
