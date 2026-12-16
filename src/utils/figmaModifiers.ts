export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e';

export interface BoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface FigmaResizeOptions {
  minWidth?: number;
  minHeight?: number;
  keepAspectRatio: boolean;
  fromCenter: boolean;
}

/**
 * Computes resized bounds following Figma modifier rules:
 * - Default: free edge/corner resize anchoring the opposite edge/corner
 * - `Shift` (`keepAspectRatio`): preserves start aspect ratio
 * - `Alt` (`fromCenter`): scales symmetrically around the box center
 * - `Shift + Alt`: proportional scaling from the box center
 */
export function computeFigmaResize(
  start: BoxRect,
  handle: ResizeHandle,
  delta: { dx: number; dy: number },
  options: FigmaResizeOptions
): BoxRect {
  const minWidth = Math.max(8, options.minWidth ?? 24);
  const minHeight = Math.max(8, options.minHeight ?? 24);
  const startW = Math.max(1, start.width);
  const startH = Math.max(1, start.height);
  const cx = start.x + startW / 2;
  const cy = start.y + startH / 2;
  const { dx, dy } = delta;
  const mul = options.fromCenter ? 2 : 1;

  const isHorizontalOnly = handle === 'w' || handle === 'e';
  const isVerticalOnly = handle === 'n' || handle === 's';
  const hasW = handle.includes('w');
  const hasE = handle.includes('e');
  const hasN = handle.includes('n');
  const hasS = handle.includes('s');

  const rawW = hasW ? startW - dx * mul : hasE ? startW + dx * mul : startW;
  const rawH = hasN ? startH - dy * mul : hasS ? startH + dy * mul : startH;

  let width = Math.max(minWidth, rawW);
  let height = Math.max(minHeight, rawH);

  if (options.keepAspectRatio) {
    const minScale = Math.max(minWidth / startW, minHeight / startH);
    if (isHorizontalOnly) {
      const scale = Math.max(minScale, rawW / startW);
      width = startW * scale;
      height = startH * scale;
    } else if (isVerticalOnly) {
      const scale = Math.max(minScale, rawH / startH);
      width = startW * scale;
      height = startH * scale;
    } else {
      const scale = Math.max(minScale, rawW / startW, rawH / startH);
      width = startW * scale;
      height = startH * scale;
    }
  }

  let x = start.x;
  let y = start.y;

  if (options.fromCenter) {
    x = cx - width / 2;
    y = cy - height / 2;
  } else {
    if (hasW) {
      x = start.x + startW - width;
    } else if (hasE) {
      x = start.x;
    } else if (options.keepAspectRatio) {
      x = cx - width / 2;
    }

    if (hasN) {
      y = start.y + startH - height;
    } else if (hasS) {
      y = start.y;
    } else if (options.keepAspectRatio) {
      y = cy - height / 2;
    }
  }

  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    width: Math.round(width * 10) / 10,
    height: Math.round(height * 10) / 10,
  };
}

/**
 * Computes Figma drawing bounding box from `start` to `current`:
 * - `Shift`: 1:1 square/circle
 * - `Alt`: centered at `start`
 */
export function computeFigmaDrawRect(
  start: Point2D,
  current: Point2D,
  options: { shiftKey: boolean; altKey: boolean }
): BoxRect {
  let dx = current.x - start.x;
  let dy = current.y - start.y;

  if (options.shiftKey) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = (dx < 0 ? -1 : 1) * side;
    dy = (dy < 0 ? -1 : 1) * side;
  }

  if (options.altKey) {
    const hw = Math.abs(dx);
    const hh = Math.abs(dy);
    return {
      x: start.x - hw,
      y: start.y - hh,
      width: hw * 2,
      height: hh * 2,
    };
  }

  return {
    x: dx < 0 ? start.x + dx : start.x,
    y: dy < 0 ? start.y + dy : start.y,
    width: Math.abs(dx),
    height: Math.abs(dy),
  };
}

/**
 * Computes Figma arrow/line endpoints:
 * - `Shift`: snaps angle to 45-degree increments
 * - `Alt`: mirrors start point across origin
 */
export function computeFigmaDrawLine(
  start: Point2D,
  current: Point2D,
  options: { shiftKey: boolean; altKey: boolean }
): { start: Point2D; end: Point2D } {
  let endX = current.x;
  let endY = current.y;

  if (options.shiftKey) {
    const dx = current.x - start.x;
    const dy = current.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      const snappedAngle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      endX = start.x + Math.cos(snappedAngle) * len;
      endY = start.y + Math.sin(snappedAngle) * len;
    }
  }

  if (options.altKey) {
    return {
      start: {
        x: 2 * start.x - endX,
        y: 2 * start.y - endY,
      },
      end: { x: endX, y: endY },
    };
  }

  return { start, end: { x: endX, y: endY } };
}

/**
 * Constrains pointer drag movement orthogonally along the dominant X or Y axis
 * (Figma `Shift + Drag`).
 */
export function computeAxisConstrainedPoint(origin: Point2D, current: Point2D): Point2D {
  const dx = current.x - origin.x;
  const dy = current.y - origin.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: current.x, y: origin.y };
  }
  return { x: origin.x, y: current.y };
}

/**
 * Resolves Figma's 0-9 number-key layer opacity shortcut:
 * - Single press: `0` -> 1.0, `1..9` -> `0.1..0.9`
 * - Rapid second press within `windowMs`: two-digit percentage (e.g. `4` + `5` -> 0.45, `0` + `0` -> 0)
 */
export function resolveFigmaOpacityShortcut(
  digit: number,
  prevDigit: number | null,
  elapsedMs: number,
  windowMs = 400
): { opacity: number; nextPrevDigit: number | null } {
  const safeDigit = Math.min(9, Math.max(0, Math.floor(digit)));
  if (prevDigit !== null && elapsedMs >= 0 && elapsedMs <= windowMs) {
    const pct = Math.min(100, Math.max(0, prevDigit * 10 + safeDigit));
    return { opacity: pct / 100, nextPrevDigit: null };
  }
  return {
    opacity: safeDigit === 0 ? 1 : safeDigit / 10,
    nextPrevDigit: safeDigit,
  };
}
