import type { SamBooleanMode } from '../types/studio';

/**
 * Combine two alpha masks (0..255) using a boolean operation.
 */
export function applyMaskBoolean(
  currentMask: Uint8ClampedArray,
  newMask: Uint8ClampedArray,
  mode: SamBooleanMode
): Uint8ClampedArray {
  const len = Math.min(currentMask.length, newMask.length);
  const out = new Uint8ClampedArray(len);

  if (mode === 'replace') {
    out.set(newMask.subarray(0, len));
    return out;
  }

  for (let i = 0; i < len; i++) {
    const a = currentMask[i];
    const b = newMask[i];
    if (mode === 'union') {
      out[i] = a > b ? a : b;
    } else {
      // subtract
      const v = a - b;
      out[i] = v > 0 ? v : 0;
    }
  }
  return out;
}

/**
 * Separable O(W*H) box blur on Float32Array.
 */
export function boxBlurFloat(
  src: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  if (radius <= 0) return new Float32Array(src);
  const r = Math.floor(radius);
  const temp = new Float32Array(width * height);
  const dst = new Float32Array(width * height);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    let sum = 0;
    let count = 0;
    for (let x = 0; x <= Math.min(r, width - 1); x++) {
      sum += src[rowOffset + x];
      count++;
    }
    for (let x = 0; x < width; x++) {
      temp[rowOffset + x] = sum / count;
      const addIdx = x + r + 1;
      const remIdx = x - r;
      if (addIdx < width) {
        sum += src[rowOffset + addIdx];
        count++;
      }
      if (remIdx >= 0) {
        sum -= src[rowOffset + remIdx];
        count--;
      }
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y <= Math.min(r, height - 1); y++) {
      sum += temp[y * width + x];
      count++;
    }
    for (let y = 0; y < height; y++) {
      dst[y * width + x] = sum / count;
      const addIdx = y + r + 1;
      const remIdx = y - r;
      if (addIdx < height) {
        sum += temp[addIdx * width + x];
        count++;
      }
      if (remIdx >= 0) {
        sum -= temp[remIdx * width + x];
        count--;
      }
    }
  }

  return dst;
}

/**
 * Separable morphological erode (radius < 0) or dilate (radius > 0).
 */
export function morphMask(
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  if (radius === 0) return new Uint8ClampedArray(mask);
  const isDilate = radius > 0;
  const r = Math.min(20, Math.abs(Math.round(radius)));
  const temp = new Uint8ClampedArray(width * height);
  const dst = new Uint8ClampedArray(width * height);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let best = isDilate ? 0 : 255;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        const v = mask[row + kx];
        if (isDilate ? v > best : v < best) best = v;
      }
      temp[row + x] = best;
    }
  }

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let best = isDilate ? 0 : 255;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height - 1, y + r);
      for (let ky = y0; ky <= y1; ky++) {
        const v = temp[ky * width + x];
        if (isDilate ? v > best : v < best) best = v;
      }
      dst[y * width + x] = best;
    }
  }

  return dst;
}

/**
 * Fast Grayscale Guided Filter (He et al.) to snap coarse masks to image edges.
 */
export function guidedFilterMask(
  guideRGBA: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  eps = 0.002
): Uint8ClampedArray {
  if (radius <= 0) return new Uint8ClampedArray(mask);
  // Two box passes need a 2r halo. Bound temporary float buffers on large images.
  if (width * height > 600000 && height > 192) {
    const filtered = new Uint8ClampedArray(width * height);
    for (let y = 0; y < height; y += 128) {
      const lo = Math.max(0, y - 2 * radius);
      const end = Math.min(height, y + 128);
      const hi = Math.min(height, end + 2 * radius);
      const strip = guidedFilterMask(guideRGBA.subarray(lo * width * 4, hi * width * 4),
        mask.subarray(lo * width, hi * width), width, hi - lo, radius, eps);
      filtered.set(strip.subarray((y - lo) * width, (end - lo) * width), y * width);
    }
    return filtered;
  }
  const n = width * height;
  const I = new Float32Array(n);
  const P = new Float32Array(n);
  const II = new Float32Array(n);
  const IP = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const idx = i * 4;
    const lum =
      (0.299 * guideRGBA[idx] +
        0.587 * guideRGBA[idx + 1] +
        0.114 * guideRGBA[idx + 2]) /
      255;
    const p = mask[i] / 255;
    I[i] = lum;
    P[i] = p;
    II[i] = lum * lum;
    IP[i] = lum * p;
  }

  const meanI = boxBlurFloat(I, width, height, radius);
  const meanP = boxBlurFloat(P, width, height, radius);
  const meanII = boxBlurFloat(II, width, height, radius);
  const meanIP = boxBlurFloat(IP, width, height, radius);

  const a = new Float32Array(n);
  const b = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const varI = meanII[i] - meanI[i] * meanI[i];
    const covIP = meanIP[i] - meanI[i] * meanP[i];
    const ai = covIP / (varI + eps);
    a[i] = ai;
    b[i] = meanP[i] - ai * meanI[i];
  }

  const meanA = boxBlurFloat(a, width, height, radius);
  const meanB = boxBlurFloat(b, width, height, radius);

  const out = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    const q = meanA[i] * I[i] + meanB[i];
    out[i] = Math.max(0, Math.min(255, Math.round(q * 255)));
  }
  return out;
}

/**
 * Feather alpha mask edges using a 2-pass box blur approximation of Gaussian blur.
 */
export function featherMask(
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  if (radius <= 0) return new Uint8ClampedArray(mask);
  const n = width * height;
  const f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = mask[i];

  const pass1 = boxBlurFloat(f, width, height, radius);
  const pass2 = boxBlurFloat(pass1, width, height, radius);

  const out = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    out[i] = Math.max(0, Math.min(255, Math.round(pass2[i])));
  }
  return out;
}

/**
 * Estimate pure foreground color on semi-transparent boundary pixels to remove halos/color spill.
 */
export function decontaminateEdges(
  srcRGBA: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  strengthPercent: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(srcRGBA);
  if (strengthPercent <= 0) return out;
  const strength = Math.min(1, Math.max(0, strengthPercent / 100));
  const searchR = 4;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const a = mask[i];
      if (a <= 2 || a >= 248) continue;

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let weightSum = 0;

      const y0 = Math.max(0, y - searchR);
      const y1 = Math.min(height - 1, y + searchR);
      const x0 = Math.max(0, x - searchR);
      const x1 = Math.min(width - 1, x + searchR);

      for (let ky = y0; ky <= y1; ky++) {
        for (let kx = x0; kx <= x1; kx++) {
          const ki = ky * width + kx;
          if (mask[ki] >= 240 && srcRGBA[ki * 4 + 3] >= 240) {
            const w = mask[ki] / (255 * (1 + (kx-x)**2 + (ky-y)**2));
            const p = ki * 4;
            sumR += srcRGBA[p] * w;
            sumG += srcRGBA[p + 1] * w;
            sumB += srcRGBA[p + 2] * w;
            weightSum += w;
          }
        }
      }

      if (weightSum > 0) {
        const idx = i * 4;
        const fgR = sumR / weightSum;
        const fgG = sumG / weightSum;
        const fgB = sumB / weightSum;
        out[idx] = Math.round(srcRGBA[idx] * (1 - strength) + fgR * strength);
        out[idx + 1] = Math.round(srcRGBA[idx + 1] * (1 - strength) + fgG * strength);
        out[idx + 2] = Math.round(srcRGBA[idx + 2] * (1 - strength) + fgB * strength);
      }
    }
  }
  return out;
}

/**
 * Full refinement pipeline: morph -> guided filter -> feather -> decontaminate -> RGBA output.
 */
export function buildRefinedRGBA(
  srcRGBA: Uint8ClampedArray,
  rawMask: Uint8ClampedArray,
  width: number,
  height: number,
  options: {
    morphRadius: number;
    guidedFilterRadius: number;
    featherRadius: number;
    decontaminate: number;
  }
): { rgba: Uint8ClampedArray; refinedMask: Uint8ClampedArray } {
  let mask = rawMask;
  if (options.morphRadius !== 0) {
    mask = morphMask(mask, width, height, options.morphRadius);
  }
  if (options.guidedFilterRadius > 0) {
    mask = guidedFilterMask(srcRGBA, mask, width, height, options.guidedFilterRadius);
  }
  if (options.featherRadius > 0) {
    mask = featherMask(mask, width, height, options.featherRadius);
  }

  const rgb =
    options.decontaminate > 0
      ? decontaminateEdges(srcRGBA, mask, width, height, options.decontaminate)
      : srcRGBA;

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    rgba[p] = rgb[p];
    rgba[p + 1] = rgb[p + 1];
    rgba[p + 2] = rgb[p + 2];
    rgba[p + 3] = Math.round(mask[i] * srcRGBA[p + 3] / 255);
  }

  return { rgba, refinedMask: mask };
}
