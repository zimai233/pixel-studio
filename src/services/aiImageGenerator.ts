export type AiImageProviderType = 'mock-demo' | 'openai-compatible' | 'custom-webhook';
export type AiGenerationMode = 'txt2img' | 'img2img';
export type AiAspectRatio = '1:1' | '4:3' | '3:4' | '16:9' | '9:16';

export const ASPECT_RATIO_DIMENSIONS: Record<AiAspectRatio, { width: number; height: number; label: string }> = {
  '1:1': { width: 1024, height: 1024, label: '1:1 方图' },
  '4:3': { width: 1152, height: 864, label: '4:3 横图' },
  '3:4': { width: 864, height: 1152, label: '3:4 竖图' },
  '16:9': { width: 1280, height: 720, label: '16:9 宽屏' },
  '9:16': { width: 720, height: 1280, label: '9:16 竖屏' },
};

export interface AiImageProviderConfig {
  provider: AiImageProviderType;
  apiBaseUrl: string;
  apiKey: string;
  model: string;
  customHeadersJson?: string;
}

export interface AiImageGenerateRequest {
  mode: AiGenerationMode;
  prompt: string;
  negativePrompt?: string;
  aspectRatio: AiAspectRatio;
  count: number;
  strength?: number; // 0..1 for img2img
  seed?: number;
  referenceImage?: File | null;
}

export interface AiGeneratedImageItem {
  file: File;
  width: number;
  height: number;
  seed?: number;
  revisedPrompt?: string;
}

export interface AiImageGenerateResult {
  provider: AiImageProviderType;
  model: string;
  isDemo: boolean;
  items: AiGeneratedImageItem[];
}

export interface AiImageProviderAdapter {
  id: AiImageProviderType;
  label: string;
  description: string;
  generate: (
    request: AiImageGenerateRequest,
    config: AiImageProviderConfig,
    signal?: AbortSignal
  ) => Promise<AiImageGenerateResult>;
}

const STORAGE_KEY = 'pixel_studio_ai_config_v1';

export const DEFAULT_AI_PROVIDER_CONFIG: AiImageProviderConfig = {
  provider: 'mock-demo',
  apiBaseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-image-1',
  customHeadersJson: '',
};

export function loadAiProviderConfig(): AiImageProviderConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_AI_PROVIDER_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_PROVIDER_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AiImageProviderConfig>;
    return {
      ...DEFAULT_AI_PROVIDER_CONFIG,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_AI_PROVIDER_CONFIG };
  }
}

export function saveAiProviderConfig(config: AiImageProviderConfig): AiImageProviderConfig {
  const normalized: AiImageProviderConfig = {
    provider: config.provider || 'mock-demo',
    apiBaseUrl: (config.apiBaseUrl || '').trim().replace(/\/+$/, ''),
    apiKey: (config.apiKey || '').trim(),
    model: (config.model || '').trim() || DEFAULT_AI_PROVIDER_CONFIG.model,
    customHeadersJson: (config.customHeadersJson || '').trim(),
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors
    }
  }
  return normalized;
}

function parseCustomHeaders(raw?: string): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && k.trim()) out[k.trim()] = v;
    }
    return out;
  } catch {
    throw new Error('自定义请求头必须是合法的 JSON 对象');
  }
}

function base64ToBlob(b64: string, mime = 'image/png'): Blob {
  const clean = b64.includes(',') ? b64.split(',')[1] : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function fileToDataUrl(file: File): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取参考图失败'));
      reader.readAsDataURL(file);
    });
  }
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:${file.type || 'image/png'};base64,${btoa(binary)}`;
}

async function urlToFile(url: string, filename: string, signal?: AbortSignal): Promise<File> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`拉取生成图片失败 (${res.status})`);
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || 'image/png' });
}

async function renderMockImage(
  request: AiImageGenerateRequest,
  index: number,
  width: number,
  height: number
): Promise<AiGeneratedImageItem> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法初始化画布渲染器');

  const palettes = [
    ['#4f46e5', '#a855f7', '#ec4899'],
    ['#0ea5e9', '#6366f1', '#14b8a6'],
    ['#f97316', '#ec4899', '#8b5cf6'],
    ['#10b981', '#3b82f6', '#6366f1'],
  ];
  const seed = (request.seed ?? Math.floor(Math.random() * 100000)) + index;
  const pal = palettes[Math.abs(seed) % palettes.length];

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, pal[0]);
  grad.addColorStop(0.55, pal[1]);
  grad.addColorStop(1, pal[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // If img2img, blend reference image underneath with stylized tint
  if (request.mode === 'img2img' && request.referenceImage) {
    const refUrl = URL.createObjectURL(request.referenceImage);
    try {
      const refImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('参考图解码失败'));
        el.src = refUrl;
      });
      ctx.save();
      const strength = Math.min(0.95, Math.max(0.15, request.strength ?? 0.55));
      ctx.globalAlpha = 1 - strength * 0.55;
      const scale = Math.max(width / refImg.width, height / refImg.height);
      const dw = refImg.width * scale;
      const dh = refImg.height * scale;
      ctx.drawImage(refImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
      ctx.restore();
    } finally {
      URL.revokeObjectURL(refUrl);
    }
  } else {
    // Decorative studio orbs
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const cx = width * (0.2 + ((seed * (i + 3)) % 60) / 100);
      const cy = height * (0.2 + ((seed * (i + 7)) % 60) / 100);
      const r = Math.min(width, height) * (0.18 + (i % 3) * 0.09);
      const orb = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      orb.addColorStop(0, 'rgba(255,255,255,0.42)');
      orb.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Prompt & reserved API badge card
  const pad = Math.round(Math.min(width, height) * 0.055);
  const cardH = Math.round(Math.min(width, height) * 0.24);
  ctx.save();
  ctx.fillStyle = 'rgba(17, 18, 32, 0.56)';
  ctx.beginPath();
  ctx.roundRect(pad, height - cardH - pad, width - pad * 2, cardH, 20);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  const titleSize = Math.max(22, Math.round(width * 0.03));
  ctx.font = `600 ${titleSize}px "Segoe UI", "Microsoft YaHei", sans-serif`;
  const modeLabel = request.mode === 'img2img' ? 'AI 图生图 · 预留接口演示' : 'AI 文生图 · 预留接口演示';
  ctx.fillText(modeLabel, pad * 1.5, height - cardH - pad + titleSize * 1.4);

  const bodySize = Math.max(16, Math.round(width * 0.022));
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = `400 ${bodySize}px "Segoe UI", "Microsoft YaHei", sans-serif`;
  const promptText = request.prompt.trim().slice(0, 48) || 'Creative studio concept';
  ctx.fillText(`Prompt: ${promptText}`, pad * 1.5, height - cardH - pad + titleSize * 1.4 + bodySize * 1.7);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText(
    `${width}×${height} · Seed ${seed} · 在右上角「AI 接口设置」中接入真实 API`,
    pad * 1.5,
    height - pad * 1.4
  );
  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('导出演示图像失败'))), 'image/png');
  });

  return {
    file: new File([blob], `ai-demo-${seed}.png`, { type: 'image/png' }),
    width,
    height,
    seed,
  };
}

const mockDemoAdapter: AiImageProviderAdapter = {
  id: 'mock-demo',
  label: '本地演示占位（未接 API）',
  description: '无需密钥即可体验无限画布 AI 生图/图生图流程，接入真实 API 后自动替换为真实模型出图。',
  async generate(request, _config, signal) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const { width, height } = ASPECT_RATIO_DIMENSIONS[request.aspectRatio];
    const count = Math.min(4, Math.max(1, request.count || 1));
    await new Promise((r) => setTimeout(r, 350));
    const items: AiGeneratedImageItem[] = [];
    for (let i = 0; i < count; i++) {
      items.push(await renderMockImage(request, i, width, height));
    }
    return {
      provider: 'mock-demo',
      model: 'demo-preview-v1',
      isDemo: true,
      items,
    };
  },
};

const openAiCompatibleAdapter: AiImageProviderAdapter = {
  id: 'openai-compatible',
  label: 'OpenAI 兼容生图接口',
  description: '适配 OpenAI Images API (/images/generations & /images/edits)、NewAPI、SiliconFlow、Flux 代理等。',
  async generate(request, config, signal) {
    const base = config.apiBaseUrl.trim().replace(/\/+$/, '');
    if (!base) throw new Error('请先填写 API Base URL');
    if (!config.apiKey.trim()) throw new Error('请先填写 API Key');
    const model = config.model.trim() || 'gpt-image-1';
    const { width, height } = ASPECT_RATIO_DIMENSIONS[request.aspectRatio];
    const count = Math.min(4, Math.max(1, request.count || 1));
    const extraHeaders = parseCustomHeaders(config.customHeadersJson);

    let res: Response;
    if (request.mode === 'img2img' && request.referenceImage) {
      const form = new FormData();
      form.append('model', model);
      form.append('prompt', request.prompt);
      form.append('n', String(count));
      form.append('size', `${width}x${height}`);
      form.append('image', request.referenceImage, request.referenceImage.name || 'reference.png');
      res = await fetch(`${base}/images/edits`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          ...extraHeaders,
        },
        body: form,
        signal,
      });
    } else {
      res = await fetch(`${base}/images/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
          ...extraHeaders,
        },
        body: JSON.stringify({
          model,
          prompt: request.prompt,
          n: count,
          size: `${width}x${height}`,
          response_format: 'b64_json',
        }),
        signal,
      });
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`AI 接口请求失败 (${res.status})${errText ? `: ${errText.slice(0, 160)}` : ''}`);
    }

    const payload = (await res.json()) as {
      data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
    };
    const entries = Array.isArray(payload.data) ? payload.data : [];
    if (entries.length === 0) throw new Error('AI 接口未返回图片数据');

    const items: AiGeneratedImageItem[] = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      let file: File;
      if (entry.b64_json) {
        const blob = base64ToBlob(entry.b64_json, 'image/png');
        file = new File([blob], `ai-gen-${Date.now()}-${i + 1}.png`, { type: 'image/png' });
      } else if (entry.url) {
        file = await urlToFile(entry.url, `ai-gen-${Date.now()}-${i + 1}.png`, signal);
      } else {
        continue;
      }
      items.push({
        file,
        width,
        height,
        revisedPrompt: entry.revised_prompt,
      });
    }

    if (items.length === 0) throw new Error('未解析到有效的生成图片');
    return {
      provider: 'openai-compatible',
      model,
      isDemo: false,
      items,
    };
  },
};

const customWebhookAdapter: AiImageProviderAdapter = {
  id: 'custom-webhook',
  label: '自定义生图 Webhook',
  description: '向自建 ComfyUI / Stable Diffusion / 后端网关发送标准 JSON 请求并接收 base64 或图片 URL。',
  async generate(request, config, signal) {
    const endpoint = config.apiBaseUrl.trim();
    if (!endpoint) throw new Error('请先填写自定义生图 Webhook URL');
    const { width, height } = ASPECT_RATIO_DIMENSIONS[request.aspectRatio];
    const count = Math.min(4, Math.max(1, request.count || 1));
    const extraHeaders = parseCustomHeaders(config.customHeadersJson);
    const referenceImageDataUrl =
      request.mode === 'img2img' && request.referenceImage
        ? await fileToDataUrl(request.referenceImage)
        : undefined;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...extraHeaders,
    };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        mode: request.mode,
        prompt: request.prompt,
        negativePrompt: request.negativePrompt || '',
        width,
        height,
        count,
        strength: request.strength ?? 0.6,
        seed: request.seed,
        model: config.model.trim() || undefined,
        referenceImageDataUrl,
      }),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`自定义接口返回错误 (${res.status})${errText ? `: ${errText.slice(0, 160)}` : ''}`);
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.startsWith('image/')) {
      const blob = await res.blob();
      const file = new File([blob], `ai-webhook-${Date.now()}.png`, { type: blob.type || 'image/png' });
      return {
        provider: 'custom-webhook',
        model: config.model || 'custom-webhook',
        isDemo: false,
        items: [{ file, width, height, seed: request.seed }],
      };
    }

    const json = (await res.json()) as {
      images?: Array<{ base64?: string; url?: string; seed?: number; width?: number; height?: number }>;
    };
    const list = Array.isArray(json.images) ? json.images : [];
    if (list.length === 0) throw new Error('自定义接口未返回 images 数组');

    const items: AiGeneratedImageItem[] = [];
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      let file: File;
      if (entry.base64) {
        const blob = base64ToBlob(entry.base64, 'image/png');
        file = new File([blob], `ai-webhook-${Date.now()}-${i + 1}.png`, { type: 'image/png' });
      } else if (entry.url) {
        file = await urlToFile(entry.url, `ai-webhook-${Date.now()}-${i + 1}.png`, signal);
      } else {
        continue;
      }
      items.push({
        file,
        width: entry.width || width,
        height: entry.height || height,
        seed: entry.seed ?? request.seed,
      });
    }

    if (items.length === 0) throw new Error('未解析到有效的生成图片');
    return {
      provider: 'custom-webhook',
      model: config.model || 'custom-webhook',
      isDemo: false,
      items,
    };
  },
};

const providerRegistry = new Map<AiImageProviderType, AiImageProviderAdapter>([
  [mockDemoAdapter.id, mockDemoAdapter],
  [openAiCompatibleAdapter.id, openAiCompatibleAdapter],
  [customWebhookAdapter.id, customWebhookAdapter],
]);

export function registerAiImageProvider(adapter: AiImageProviderAdapter): void {
  providerRegistry.set(adapter.id, adapter);
}

export function getAiImageProvider(id: AiImageProviderType): AiImageProviderAdapter {
  return providerRegistry.get(id) ?? mockDemoAdapter;
}

export function listAiImageProviders(): AiImageProviderAdapter[] {
  return Array.from(providerRegistry.values());
}

export async function generateAiImages(
  request: AiImageGenerateRequest,
  configOverride?: AiImageProviderConfig,
  signal?: AbortSignal
): Promise<AiImageGenerateResult> {
  if (!request.prompt.trim()) {
    throw new Error('请输入生图提示词（Prompt）');
  }
  const config = configOverride ?? loadAiProviderConfig();
  const adapter = getAiImageProvider(config.provider);
  return adapter.generate(request, config, signal);
}
