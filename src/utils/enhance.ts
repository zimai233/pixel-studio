// Range-weighted denoising followed by thresholded luminance sharpening.
// Keep the input alpha channel and exclude transparent neighbours from both passes.
export function enhance(data: Uint8ClampedArray, w: number, h: number, noise: number, sharp: number) {
  const clean = new Uint8ClampedArray(data);
  const amount = noise / 100;
  const weights = Float32Array.from({ length: 766 }, (_, i) =>
    Math.exp(-(i * i) / (2 * (18 + 65 * amount) ** 2)));
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      if (amount && data[p + 3]) {
        let sum = 0, r = 0, g = 0, b = 0;
        for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) {
          for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
            const q = (v * w + u) * 4;
            const diff = Math.abs(data[q] - data[p]) + Math.abs(data[q + 1] - data[p + 1])
              + Math.abs(data[q + 2] - data[p + 2]);
            const weight = weights[diff] * data[q + 3];
            sum += weight;
            r += data[q] * weight;
            g += data[q + 1] * weight;
            b += data[q + 2] * weight;
          }
        }
        clean[p] += (r / sum - data[p]) * amount;
        clean[p + 1] += (g / sum - data[p + 1]) * amount;
        clean[p + 2] += (b / sum - data[p + 2]) * amount;
      }
      lum[p / 4] = 0.299 * clean[p] + 0.587 * clean[p + 1] + 0.114 * clean[p + 2];
    }
  }
  if (sharp) for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!data[4 * i + 3]) continue;
      let total = 0, sum = 0;
      for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) {
        for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) {
          const j = v * w + u;
          const weight = (3 - Math.abs(x - u)) * (3 - Math.abs(y - v)) * data[j * 4 + 3];
          total += weight;
          sum += lum[j] * weight;
        }
      }
      const detail = lum[i] - sum / total;
      const delta = Math.sign(detail) * Math.min(32, Math.max(0, Math.abs(detail) - 1.5) * sharp / 52);
      for (let c = 0; c < 3; c++) clean[i * 4 + c] += delta;
    }
  }
  return clean;
}
