import {
  AutoProcessor,
  RawImage,
  SamModel,
  env,
  pipeline,
} from '@huggingface/transformers';
import type { SamBox, SamPoint } from '../types/studio';

env.allowLocalModels = false;
env.useBrowserCache = true;

type ProgressPayload = {
  status: 'loading' | 'ready' | 'running' | 'error';
  message: string;
  progress?: number;
  backend?: 'webgpu' | 'wasm';
};

function postProgress(requestId: string, payload: ProgressPayload) {
  self.postMessage({ type: 'progress', requestId, ...payload });
}

async function detectBackend(): Promise<'webgpu' | 'wasm'> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (gpu) {
      const adapter = await gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback to wasm
  }
  return 'wasm';
}

let useWasm = false;
let rmbgPipeline: ((img: RawImage) => Promise<RawImage[]>) | null = null;
let samCache: {
  model: Awaited<ReturnType<typeof SamModel.from_pretrained>>;
  processor: Awaited<ReturnType<typeof AutoProcessor.from_pretrained>>;
} | null = null;

// Cached SAM image embedding for the current active image
let currentSamImageKey: string | null = null;
let currentSamEmbeddings: Record<string, unknown> | null = null;
let currentSamRawImage: RawImage | null = null;

function rgbaToRawImage(rgba: Uint8ClampedArray, width: number, height: number): RawImage {
  return new RawImage(rgba, width, height, 4);
}

function extractAlphaFromRawImage(img: RawImage): Uint8ClampedArray {
  const n = img.width * img.height;
  const out = new Uint8ClampedArray(n);
  if (img.channels === 1) {
    out.set(img.data.subarray(0, n));
  } else if (img.channels === 4) {
    for (let i = 0; i < n; i++) {
      out[i] = img.data[i * 4 + 3];
    }
  } else if (img.channels === 3) {
    for (let i = 0; i < n; i++) {
      out[i] = img.data[i * 3];
    }
  }
  return out;
}

async function runRmbgAutoMatte(
  requestId: string,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  backend: 'webgpu' | 'wasm'
): Promise<Uint8ClampedArray> {
  if (!rmbgPipeline) {
    postProgress(requestId, {
      status: 'loading',
      message: '准备中...',
      progress: 0,
      backend,
    });

    rmbgPipeline = (await pipeline('background-removal', 'briaai/RMBG-1.4', {
      dtype: backend === 'wasm' ? 'q8' : 'fp32',
      device: backend,
      progress_callback: (info) => {
        if ('progress' in info && typeof info.progress === 'number') {
          postProgress(requestId, {
            status: 'loading',
            message: '加载资源中...',
            progress: Math.round(info.progress),
            backend,
          });
        }
      },
    })) as unknown as (img: RawImage) => Promise<RawImage[]>;
  }

  postProgress(requestId, {
    status: 'running',
    message: '抠图中...',
    backend,
  });

  const rawImage = rgbaToRawImage(rgba, width, height);
  const result = await rmbgPipeline(rawImage);
  const first = Array.isArray(result) ? result[0] : result;
  return extractAlphaFromRawImage(first);
}

async function ensureSamLoaded(requestId: string, backend: 'webgpu' | 'wasm') {
  if (samCache) return samCache;
  const modelId = 'Xenova/slimsam-77-uniform';
  postProgress(requestId, {
    status: 'loading',
    message: '准备选区...',
    progress: 0,
    backend,
  });

  const [model, processor] = await Promise.all([
    SamModel.from_pretrained(modelId, {
      device: backend,
      progress_callback: (info) => {
        if ('progress' in info && typeof info.progress === 'number') {
          postProgress(requestId, {
            status: 'loading',
            message: '加载选区资源...',
            progress: Math.round(info.progress),
            backend,
          });
        }
      },
    }),
    AutoProcessor.from_pretrained(modelId),
  ]);

  samCache = { model, processor };
  return samCache;
}

async function runSamPrompt(
  requestId: string,
  imageKey: string,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  points: SamPoint[],
  box: SamBox | null,
  backend: 'webgpu' | 'wasm'
): Promise<Uint8ClampedArray> {
  const { model, processor } = await ensureSamLoaded(requestId, backend);

  if (currentSamImageKey !== imageKey || !currentSamEmbeddings || !currentSamRawImage) {
    postProgress(requestId, {
      status: 'running',
      message: '分析画面...',
      backend,
    });
    const rawImage = rgbaToRawImage(rgba, width, height).rgb();
    const imgInputs = await processor(rawImage);
    const embeddings = await (model as unknown as {
      get_image_embeddings: (inp: unknown) => Promise<Record<string, unknown>>;
    }).get_image_embeddings(imgInputs);

    currentSamImageKey = imageKey;
    currentSamEmbeddings = embeddings;
    currentSamRawImage = rawImage;
  }

  postProgress(requestId, {
    status: 'running',
    message: '识别中...',
    backend,
  });

  const inputPoints =
    points.length > 0
      ? [points.map((p) => [Math.round(p.x * width), Math.round(p.y * height)])]
      : undefined;
  const inputLabels =
    points.length > 0 ? [points.map((p) => p.label)] : undefined;
  const inputBoxes = box
    ? [
        [
          [
            Math.round(Math.min(box.x1, box.x2) * width),
            Math.round(Math.min(box.y1, box.y2) * height),
            Math.round(Math.max(box.x1, box.x2) * width),
            Math.round(Math.max(box.y1, box.y2) * height),
          ],
        ],
      ]
    : undefined;

  const promptInputs = await (processor as unknown as (
    img: RawImage,
    opts: Record<string, unknown>
  ) => Promise<Record<string, unknown>>)(
    currentSamRawImage,
    {
      ...(inputPoints ? { input_points: inputPoints, input_labels: inputLabels } : {}),
      ...(inputBoxes ? { input_boxes: inputBoxes } : {}),
    }
  );

  // Strip pixel_values so SamModel uses cached image_embeddings directly without re-encoding
  const { pixel_values: _unused, ...promptOnly } = promptInputs;
  void _unused;

  const outputs = await (model as unknown as (inp: Record<string, unknown>) => Promise<{
    pred_masks: unknown;
    iou_scores: { data: Float32Array };
  }>)({
    ...currentSamEmbeddings,
    ...promptOnly,
  });

  const masks = await (processor as unknown as {
    post_process_masks: (
      pred: unknown,
      orig: unknown,
      reshaped: unknown
    ) => Promise<Array<{ data: Uint8Array | Float32Array; dims: number[] }>>;
  }).post_process_masks(
    outputs.pred_masks,
    promptInputs.original_sizes,
    promptInputs.reshaped_input_sizes
  );

  const scores = outputs.iou_scores.data;
  let bestIdx = 0;
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] > scores[bestIdx]) bestIdx = i;
  }

  const maskTensor = masks[0];
  const [, numMasks, mh, mw] = maskTensor.dims.length === 4 ? maskTensor.dims : [1, 1, height, width];
  const chosenIdx = Math.min(bestIdx, numMasks - 1);
  const offset = chosenIdx * mh * mw;
  const out = new Uint8ClampedArray(width * height);
  const data = maskTensor.data;
  for (let i = 0; i < width * height; i++) {
    const val = data[offset + i];
    out[i] = val > 0.5 || val === 1 ? 255 : 0;
  }
  return out;
}

self.onmessage = async (event: MessageEvent) => {
  const { type, requestId } = event.data;

  try {
    let backend = useWasm ? 'wasm' as const : await detectBackend();

    if (type === 'auto-matte') {
      const { rgbaBuffer, width, height } = event.data as {
        rgbaBuffer: ArrayBuffer;
        width: number;
        height: number;
      };
      const rgba = new Uint8ClampedArray(rgbaBuffer);
      let alpha: Uint8ClampedArray;
      try {
        alpha = await runRmbgAutoMatte(requestId, rgba, width, height, backend);
      } catch (error) {
        if (backend === 'wasm') throw error;
        rmbgPipeline = null;
        useWasm = true;
        backend = 'wasm';
        postProgress(requestId, {status: 'loading', message: '正在切换兼容模式…', backend});
        alpha = await runRmbgAutoMatte(requestId, rgba, width, height, backend);
      }
      if (alpha.length !== width * height) throw Error('模型返回的蒙版尺寸不正确');

      postProgress(requestId, { status: 'ready', message: '抠图完成', backend });
      self.postMessage(
        { type: 'result', requestId, maskBuffer: alpha.buffer },
        { transfer: [alpha.buffer] }
      );
    } else if (type === 'sam-prompt') {
      const { imageKey, rgbaBuffer, width, height, points, box } = event.data as {
        imageKey: string;
        rgbaBuffer: ArrayBuffer;
        width: number;
        height: number;
        points: SamPoint[];
        box: SamBox | null;
      };
      const rgba = new Uint8ClampedArray(rgbaBuffer);
      let alpha: Uint8ClampedArray;
      try {
        alpha = await runSamPrompt(requestId, imageKey, rgba, width, height, points, box, backend);
      } catch (error) {
        if (backend === 'wasm') throw error;
        samCache = null;
        currentSamEmbeddings = null;
        useWasm = true;
        backend = 'wasm';
        alpha = await runSamPrompt(requestId, imageKey, rgba, width, height, points, box, backend);
      }
      postProgress(requestId, { status: 'ready', message: '选区完成', backend });
      self.postMessage(
        { type: 'result', requestId, maskBuffer: alpha.buffer },
        { transfer: [alpha.buffer] }
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    postProgress(requestId, { status: 'error', message: `处理失败: ${message}` });
    self.postMessage({ type: 'error', requestId, error: message });
  }
};
