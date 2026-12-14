import { encode as encodeJpeg } from '@jsquash/jpeg';
import { encode as encodeWebp } from '@jsquash/webp';
import { encode as encodeAvif } from '@jsquash/avif';
import { optimise as optimisePng } from '@jsquash/oxipng';
import type { CompressFormat } from '../types/studio';

function formatToMime(format: CompressFormat): string {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'png':
      return 'image/png';
    case 'avif':
      return 'image/avif';
  }
}

self.onmessage = async (event: MessageEvent) => {
  const { requestId, rgbaBuffer, width, height, format, quality } = event.data as {
    requestId: string;
    rgbaBuffer: ArrayBuffer;
    width: number;
    height: number;
    format: CompressFormat;
    quality: number;
  };

  try {
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const imageData = new ImageData(rgba, width, height);
    let outBuffer: ArrayBuffer;

    if (format === 'jpeg') {
      outBuffer = await encodeJpeg(imageData, { quality });
    } else if (format === 'webp') {
      outBuffer = await encodeWebp(imageData, { quality });
    } else if (format === 'avif') {
      const cqLevel = Math.round(((100 - quality) / 100) * 63);
      outBuffer = await encodeAvif(imageData, { cqLevel });
    } else {
      // Encode ImageData to PNG via OffscreenCanvas first, then optimize losslessly with OxiPNG
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d')!;
      ctx.putImageData(imageData, 0, 0);
      const pngBlob = await canvas.convertToBlob({ type: 'image/png' });
      const rawPngBuf = await pngBlob.arrayBuffer();
      const level = quality >= 85 ? 1 : quality >= 50 ? 2 : 3;
      outBuffer = await optimisePng(rawPngBuf, { level });
    }

    self.postMessage(
      {
        type: 'result',
        requestId,
        buffer: outBuffer,
        mime: formatToMime(format),
      },
      { transfer: [outBuffer] }
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      requestId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
