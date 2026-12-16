import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ASPECT_RATIO_DIMENSIONS,
  DEFAULT_AI_PROVIDER_CONFIG,
  generateAiImages,
  getAiImageProvider,
  listAiImageProviders,
  loadAiProviderConfig,
} from './aiImageGenerator';

describe('aiImageGenerator', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers all built-in provider adapters', () => {
    const ids = listAiImageProviders().map((p) => p.id);
    expect(ids).toEqual(['mock-demo', 'openai-compatible', 'custom-webhook']);
    expect(getAiImageProvider('openai-compatible').id).toBe('openai-compatible');
  });

  it('exposes accurate aspect ratio pixel presets and safe default config', () => {
    expect(ASPECT_RATIO_DIMENSIONS['16:9']).toEqual({
      width: 1280,
      height: 720,
      label: '16:9 宽屏',
    });
    expect(loadAiProviderConfig()).toEqual(DEFAULT_AI_PROVIDER_CONFIG);
  });

  it('validates prompt before invoking provider', async () => {
    await expect(
      generateAiImages({
        mode: 'txt2img',
        prompt: '   ',
        aspectRatio: '1:1',
        count: 1,
      })
    ).rejects.toThrow('请输入生图提示词');
  });

  it('parses OpenAI-compatible b64_json responses into File objects', async () => {
    const tinyPngB64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [{ b64_json: tinyPngB64, revised_prompt: 'refined' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await generateAiImages(
      { mode: 'txt2img', prompt: 'neon sneaker product photo', aspectRatio: '1:1', count: 1 },
      {
        provider: 'openai-compatible',
        apiBaseUrl: 'https://example.com/v1/',
        apiKey: 'sk-test',
        model: 'gpt-image-1',
      }
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.com/v1/images/generations',
      expect.objectContaining({ method: 'POST' })
    );
    expect(res.isDemo).toBe(false);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].file.size).toBeGreaterThan(0);
    expect(res.items[0].revisedPrompt).toBe('refined');
  });

  it('sends img2img payload to custom-webhook and parses base64 images', async () => {
    const tinyPngB64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ images: [{ base64: tinyPngB64, seed: 42, width: 1152, height: 864 }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const refFile = new File([new Uint8Array([1, 2, 3])], 'ref.png', { type: 'image/png' });
    const res = await generateAiImages(
      {
        mode: 'img2img',
        prompt: 'cyberpunk lighting',
        aspectRatio: '4:3',
        count: 1,
        strength: 0.7,
        referenceImage: refFile,
      },
      {
        provider: 'custom-webhook',
        apiBaseUrl: 'https://my-comfy.example.com/api/generate',
        apiKey: '',
        model: 'flux-dev',
      }
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.mode).toBe('img2img');
    expect(body.referenceImageDataUrl).toContain('data:image/png;base64,');
    expect(res.items[0].seed).toBe(42);
    expect(res.items[0].width).toBe(1152);
  });
});
