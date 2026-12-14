import type { CompressFormat } from '../types/studio';

class CodecClient {
  private worker: Worker | null = null;
  private pending = new Map<
    string,
    { resolve: (blob: Blob) => void; reject: (err: Error) => void }
  >();

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(
        new URL('../workers/codecWorker.ts', import.meta.url),
        { type: 'module' }
      );
      this.worker.onmessage = (event: MessageEvent) => {
        const { type, requestId } = event.data;
        const entry = this.pending.get(requestId);
        if (!entry) return;
        this.pending.delete(requestId);

        if (type === 'result') {
          entry.resolve(new Blob([event.data.buffer], { type: event.data.mime }));
        } else {
          entry.reject(new Error(event.data.error));
        }
      };
    }
    return this.worker;
  }

  encodeImage(
    rgba: Uint8ClampedArray,
    width: number,
    height: number,
    format: CompressFormat,
    quality: number
  ): Promise<Blob> {
    const requestId = crypto.randomUUID();
    const copy = new Uint8ClampedArray(rgba);
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      this.getWorker().postMessage(
        {
          requestId,
          rgbaBuffer: copy.buffer,
          width,
          height,
          format,
          quality,
        },
        [copy.buffer]
      );
    });
  }
}

export const codecClient = new CodecClient();
