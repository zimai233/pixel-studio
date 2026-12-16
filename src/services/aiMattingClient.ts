import type { ModelProgress, SamBox, SamPoint } from '../types/studio';

class AiMattingClient {
  private worker: Worker | null = null;
  private pending = new Map<
    string,
    {
      resolve: (mask: Uint8ClampedArray) => void;
      reject: (err: Error) => void;
      onProgress?: (p: ModelProgress) => void;
    }
  >();

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(
        new URL('../workers/aiMattingWorker.ts', import.meta.url),
        { type: 'module' }
      );
      this.worker.onerror = () => this.cancel('处理引擎加载失败，请刷新重试');
      this.worker.onmessage = (event: MessageEvent) => {
        const { type, requestId } = event.data;
        const entry = this.pending.get(requestId);
        if (!entry) return;

        if (type === 'progress') {
          entry.onProgress?.({
            status: event.data.status,
            message: event.data.message,
            progress: event.data.progress,
            backend: event.data.backend,
          });
        } else if (type === 'result') {
          this.pending.delete(requestId);
          entry.resolve(new Uint8ClampedArray(event.data.maskBuffer));
        } else if (type === 'error') {
          this.pending.delete(requestId);
          entry.reject(new Error(event.data.error));
        }
      };
    }
    return this.worker;
  }

  cancel(message = '处理已取消') {
    this.worker?.terminate();
    this.worker = null;
    for (const request of this.pending.values()) request.reject(new Error(message));
    this.pending.clear();
  }

  runAutoMatte(
    rgba: Uint8ClampedArray,
    width: number,
    height: number,
    onProgress?: (p: ModelProgress) => void
  ): Promise<Uint8ClampedArray> {
    const requestId = crypto.randomUUID();
    const copy = new Uint8ClampedArray(rgba);
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject, onProgress });
      this.getWorker().postMessage(
        {
          type: 'auto-matte',
          requestId,
          rgbaBuffer: copy.buffer,
          width,
          height,
        },
        [copy.buffer]
      );
    });
  }

  runSamPrompt(
    imageKey: string,
    rgba: Uint8ClampedArray,
    width: number,
    height: number,
    points: SamPoint[],
    box: SamBox | null,
    onProgress?: (p: ModelProgress) => void
  ): Promise<Uint8ClampedArray> {
    const requestId = crypto.randomUUID();
    const copy = new Uint8ClampedArray(rgba);
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject, onProgress });
      this.getWorker().postMessage(
        {
          type: 'sam-prompt',
          requestId,
          imageKey,
          rgbaBuffer: copy.buffer,
          width,
          height,
          points,
          box,
        },
        [copy.buffer]
      );
    });
  }
}

export const aiMattingClient = new AiMattingClient();
