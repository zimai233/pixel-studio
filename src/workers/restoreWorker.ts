/// <reference types="vite/client" />
import { enhance } from '../utils/enhance';

async function superResolve(src: ImageData, dst: OffscreenCanvasRenderingContext2D) {
  const { loadNetwork } = await import('./superResolution');
  const predict = await loadNetwork();
  const { width: w, height: h } = src;
  // Discard overlapping borders so convolution padding cannot leave tile seams.
  const step = 128, pad = 14;
  const count = Math.ceil(w / step) * Math.ceil(h / step);
  let done = 0;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const tw = Math.min(step, w - x), th = Math.min(step, h - y);
      const iw = tw + 2 * pad, ih = th + 2 * pad;
      const pixels = new Float32Array(iw * ih * 3);
      for (let v = 0; v < ih; v++) {
        for (let u = 0; u < iw; u++) {
          const j = (Math.min(h - 1, Math.max(0, y + v - pad)) * w
            + Math.min(w - 1, Math.max(0, x + u - pad))) * 4;
          for (let c = 0; c < 3; c++) pixels[(v * iw + u) * 3 + c] = src.data[j + c];
        }
      }
      const rgb = await predict(pixels, iw, ih);
      const tile = dst.getImageData(2 * x, 2 * y, 2 * tw, 2 * th);
      for (let v = 0; v < 2 * th; v++) {
        for (let u = 0; u < 2 * tw; u++) {
          const j = (v * tw * 2 + u) * 4;
          const k = ((v + 2 * pad) * iw * 2 + u + 2 * pad) * 3;
          if (tile.data[j + 3] === 255) {
            for (let c = 0; c < 3; c++) tile.data[j + c] = rgb[k + c];
          }
        }
      }
      dst.putImageData(tile, 2 * x, 2 * y);
      self.postMessage({ progress: 10 + Math.round(86 * ++done / count) });
    }
  }
}

self.onmessage = async ({ data: { file, scale, ai, noise, sharp } }) => {
  try {
    const image = await createImageBitmap(file);
    const { width: w, height: h } = image;
    if (w * h * scale * scale > 16e6 || Math.max(w, h) * scale > 8192) {
      image.close();
      throw Error('输出超过处理上限，请选择更小的倍率或先缩小原图');
    }
    const input = new OffscreenCanvas(w, h);
    const ctx = input.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    image.close();
    const src = ctx.getImageData(0, 0, w, h);
    src.data.set(enhance(src.data, w, h, noise, ai ? sharp * 0.4 : sharp));
    ctx.putImageData(src, 0, 0);
    self.postMessage({ progress: 10 });
    const output = new OffscreenCanvas(w * scale, h * scale);
    const dst = output.getContext('2d', { willReadFrequently: true })!;
    dst.imageSmoothingQuality = 'high';
    dst.drawImage(input, 0, 0, output.width, output.height);
    if (ai) await superResolve(src, dst);
    const blob = await output.convertToBlob({ type: 'image/png' });
    self.postMessage({ blob });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
