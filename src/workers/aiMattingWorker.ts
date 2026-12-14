import {
  AutoModel,
  AutoProcessor,
  RawImage,
  SamModel,
  env,
  pipeline,
} from '@huggingface/transformers';
import * as ort from 'onnxruntime-web';
import type { MattingModelId, SamBox, SamPoint } from '../types/studio';

// Allow remote model fetching from Hugging Face Hub and local caching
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
    if ('gpu' in navigator && (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu) {
      const adapter = await (navigator as Navigator & { gpu: { requestAdapter: () => Promise<unknown> } }).gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback to wasm
  }
  return 'wasm';
}

// Cached model instances
const autoPipelines = new Map<string, unknown>();
let birefnetCache: { model: Awaited<ReturnType<typeof AutoModel.from_pretrained>>; processor: Awaited<ReturnType<typeof AutoProcessor.from_pretrained>> } | null = null;
let animeSegSession: ort.InferenceSession | null = null;
let samCache: {
  model: Awaited<ReturnType<typeof SamModel.from_pretrained>>;
  processor: Awaited<ReturnType<typeof AutoProcessor.from_pretrained>>;
} | null = null;

// Cached SAM image embedding for the current active image
let currentSamImageKey: string | null = null;
let currentSamEmbeddings: Record<string, unknown> | null = null;
let currentSamRawImage: RawImage | null = null;

async function fetchWithCache(url: string, onProgress?: (p: number) => void): Promise<ArrayBuffer> {
  const cacheName = 'pixel-studio-onnx-v1';
  if ('caches' in self) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(url);
    if (cached) {
      onProgress?.(100);
      return cached.arrayBuffer();
    }
  }

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`下载模型失败 (${resp.status}): ${url}`);
  }

  const contentLength = Number(resp.headers.get('content-length') || 0);
  const reader = resp.body?.getReader();
  if (!reader) {
    const buf = await resp.arrayBuffer();
    if ('caches' in self) {
      const cache = await caches.open(cacheName);
      await cache.put(url, new Response(buf));
    }
    return buf;
  }

  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (contentLength > 0 && onProgress) {
      onProgress(Math.min(99, Math.round((received / contentLength) * 100)));
    }
  }

  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }

  if ('caches' in self) {
    const cache = await caches.open(cacheName);
    await cache.put(url, new Response(combined.buffer));
  }
  onProgress?.(100);
  return combined.buffer;
}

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

async function runTransformersBgRemoval(
  requestId: string,
  modelId: string,
  label: string,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  backend: 'webgpu' | 'wasm'
): Promise<Uint8ClampedArray> {
  const cacheKey = `${modelId}:${backend}`;
  let pipe = autoPipelines.get(cacheKey) as ((img: RawImage) => Promise<RawImage[]>) | undefined;

  if (!pipe) {
    postProgress(requestId, {
      status: 'loading',
      message: `正在加载 ${label} (${backend.toUpperCase()})...`,
      progress: 0,
      backend,
    });

    pipe = (await pipeline('background-removal', modelId, {
      device: backend,
      progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
        if (typeof info.progress === 'number') {
          postProgress(requestId, {
            status: 'loading',
            message: `下载 ${label} (${info.file ?? '权重'})...`,
            progress: Math.round(info.progress),
            backend,
          });
        }
      },
    })) as unknown as (img: RawImage) => Promise<RawImage[]>;
    autoPipelines.set(cacheKey, pipe);
  }

  postProgress(requestId, {
    status: 'running',
    message: `正在使用 ${label} 推理...`,
    backend,
  });

  const rawImage = rgbaToRawImage(rgba, width, height);
  const result = await pipe(rawImage);
  const first = Array.isArray(result) ? result[0] : result;
  return extractAlphaFromRawImage(first);
}

async function runBiRefNetLite(
  requestId: string,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  backend: 'webgpu' | 'wasm'
): Promise<Uint8ClampedArray> {
  const modelId = 'onnx-community/BiRefNet_lite-ONNX';
  if (!birefnetCache) {
    postProgress(requestId, {
      status: 'loading',
      message: `正在加载 BiRefNet-lite (${backend.toUpperCase()})...`,
      progress: 0,
      backend,
    });
    const [model, processor] = await Promise.all([
      AutoModel.from_pretrained(modelId, {
        device: backend,
        dtype: backend === 'webgpu' ? 'fp16' : 'fp32',
        progress_callback: (info) => {
          if ('progress' in info && typeof info.progress === 'number') {
            const file = 'file' in info ? String(info.file) : '模型';
            postProgress(requestId, {
              status: 'loading',
              message: `下载 BiRefNet-lite (${file})...`,
              progress: Math.round(info.progress),
              backend,
            });
          }
        },
      }),
      AutoProcessor.from_pretrained(modelId),
    ]);
    birefnetCache = { model, processor };
  }

  postProgress(requestId, {
    status: 'running',
    message: '正在使用 BiRefNet-lite 精细抠图...',
    backend,
  });

  const rawImage = rgbaToRawImage(rgba, width, height).rgb();
  const { pixel_values } = await birefnetCache.processor(rawImage);
  const outputs = await birefnetCache.model({ input_image: pixel_values });
  const outputTensor = outputs.output_image ?? outputs.logits ?? Object.values(outputs)[0];
  const maskTensor = outputTensor[0].sigmoid().mul(255).to('uint8');
  const maskImg = await RawImage.fromTensor(maskTensor).resize(width, height);
  return extractAlphaFromRawImage(maskImg);
}

async function runAnimeSeg(
  requestId: string,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  backend: 'webgpu' | 'wasm'
): Promise<Uint8ClampedArray> {
  if (!animeSegSession) {
    const url = 'https://huggingface.co/skytnt/anime-seg/resolve/main/isnetis.onnx';
    postProgress(requestId, {
      status: 'loading',
      message: `正在加载 SkyTNT 动漫分割模型 (${backend.toUpperCase()})...`,
      progress: 0,
      backend,
    });

    const buf = await fetchWithCache(url, (p) => {
      postProgress(requestId, {
        status: 'loading',
        message: '下载动漫专项模型 isnetis.onnx...',
        progress: p,
        backend,
      });
    });

    ort.env.wasm.numThreads = 1;
    animeSegSession = await ort.InferenceSession.create(buf, {
      executionProviders: backend === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'],
    });
  }

  postProgress(requestId, {
    status: 'running',
    message: '正在使用动漫专项模型推理...',
    backend,
  });

  const targetSize = 1024;
  // Letterbox resize onto 1024x1024 offscreen canvas
  const scale = Math.min(targetSize / width, targetSize / height);
  const newW = Math.round(width * scale);
  const newH = Math.round(height * scale);
  const padX = Math.floor((targetSize - newW) / 2);
  const padY = Math.floor((targetSize - newH) / 2);

  const srcCanvas = new OffscreenCanvas(width, height);
  const srcCtx = srcCanvas.getContext('2d')!;
  srcCtx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);

  const inputCanvas = new OffscreenCanvas(targetSize, targetSize);
  const inputCtx = inputCanvas.getContext('2d')!;
  inputCtx.fillStyle = '#000000';
  inputCtx.fillRect(0, 0, targetSize, targetSize);
  inputCtx.drawImage(srcCanvas, padX, padY, newW, newH);

  const inputPixels = inputCtx.getImageData(0, 0, targetSize, targetSize).data;
  const floatData = new Float32Array(3 * targetSize * targetSize);
  const plane = targetSize * targetSize;
  for (let i = 0; i < plane; i++) {
    floatData[i] = inputPixels[i * 4] / 255;
    floatData[plane + i] = inputPixels[i * 4 + 1] / 255;
    floatData[2 * plane + i] = inputPixels[i * 4 + 2] / 255;
  }

  const inputName = animeSegSession.inputNames[0];
  const tensor = new ort.Tensor('float32', floatData, [1, 3, targetSize, targetSize]);
  const results = await animeSegSession.run({ [inputName]: tensor });
  const outputTensor = results[animeSegSession.outputNames[0]];
  const maskData = outputTensor.data as Float32Array;

  // Render 1024x1024 mask to offscreen canvas, crop letterbox & resize back to original size
  const maskCanvas = new OffscreenCanvas(targetSize, targetSize);
  const maskCtx = maskCanvas.getContext('2d')!;
  const maskRgba = new Uint8ClampedArray(plane * 4);
  for (let i = 0; i < plane; i++) {
    const v = Math.max(0, Math.min(255, Math.round(maskData[i] * 255)));
    maskRgba[i * 4] = v;
    maskRgba[i * 4 + 1] = v;
    maskRgba[i * 4 + 2] = v;
    maskRgba[i * 4 + 3] = 255;
  }
  maskCtx.putImageData(new ImageData(maskRgba, targetSize, targetSize), 0, 0);

  const outCanvas = new OffscreenCanvas(width, height);
  const outCtx = outCanvas.getContext('2d')!;
  outCtx.drawImage(maskCanvas, padX, padY, newW, newH, 0, 0, width, height);
  const outData = outCtx.getImageData(0, 0, width, height).data;

  const alpha = new Uint8ClampedArray(width * height);
  for (let i = 0; i < width * height; i++) {
    alpha[i] = outData[i * 4];
  }
  return alpha;
}

async function ensureSamLoaded(requestId: string, backend: 'webgpu' | 'wasm') {
  if (samCache) return samCache;
  const modelId = 'Xenova/slimsam-77-uniform';
  postProgress(requestId, {
    status: 'loading',
    message: `正在加载交互式主体模型 SlimSAM (${backend.toUpperCase()})...`,
    progress: 0,
    backend,
  });

  const [model, processor] = await Promise.all([
    SamModel.from_pretrained(modelId, {
      device: backend,
      progress_callback: (info) => {
        if ('progress' in info && typeof info.progress === 'number') {
          const file = 'file' in info ? String(info.file) : '权重';
          postProgress(requestId, {
            status: 'loading',
            message: `下载 SlimSAM (${file})...`,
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
      message: '首次点选：正在提取图像特征 (后续点击将毫秒响应)...',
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
    message: '正在解码选区蒙版...',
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
  ) => Promise<{ original_sizes: unknown; reshaped_input_sizes: unknown }>)(
    currentSamRawImage,
    {
      ...(inputPoints ? { input_points: inputPoints, input_labels: inputLabels } : {}),
      ...(inputBoxes ? { input_boxes: inputBoxes } : {}),
    }
  );

  const outputs = await (model as unknown as (inp: Record<string, unknown>) => Promise<{
    pred_masks: unknown;
    iou_scores: { data: Float32Array };
  }>)({
    ...currentSamEmbeddings,
    ...promptInputs,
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

  // Pick highest IoU score mask among the 3 predicted candidates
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
    const backend = await detectBackend();

    if (type === 'auto-matte') {
      const { modelId, rgbaBuffer, width, height } = event.data as {
        modelId: MattingModelId;
        rgbaBuffer: ArrayBuffer;
        width: number;
        height: number;
      };
      const rgba = new Uint8ClampedArray(rgbaBuffer);
      let alpha: Uint8ClampedArray;

      if (modelId === 'rmbg-1.4') {
        alpha = await runTransformersBgRemoval(
          requestId,
          'briaai/RMBG-1.4',
          'RMBG-1.4 (通用/摄影)',
          rgba,
          width,
          height,
          backend
        );
      } else if (modelId === 'modnet') {
        alpha = await runTransformersBgRemoval(
          requestId,
          'Xenova/modnet',
          'MODNet (人像极速)',
          rgba,
          width,
          height,
          backend
        );
      } else if (modelId === 'birefnet-lite') {
        alpha = await runBiRefNetLite(requestId, rgba, width, height, backend);
      } else {
        alpha = await runAnimeSeg(requestId, rgba, width, height, backend);
      }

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
      const alpha = await runSamPrompt(
        requestId,
        imageKey,
        rgba,
        width,
        height,
        points,
        box,
        backend
      );
      postProgress(requestId, { status: 'ready', message: '主体选区完成', backend });
      self.postMessage(
        { type: 'result', requestId, maskBuffer: alpha.buffer },
        { transfer: [alpha.buffer] }
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    postProgress(requestId, { status: 'error', message: `推理失败: ${message}` });
    self.postMessage({ type: 'error', requestId, error: message });
  }
};
