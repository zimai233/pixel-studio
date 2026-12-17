import { describe, expect, it, vi } from 'vitest';
import {
  ensureRasterImageFile,
  isArtCraftMessage,
  sendFileToArtCraft,
} from './artcraftBridge';

describe('artcraftBridge', () => {
  it('validates ArtCraft bridge messages including selection capture', () => {
    expect(isArtCraftMessage({ type: 'artcraft:ready', app: 'photocraft' }, 'photocraft')).toBe(true);
    expect(
      isArtCraftMessage({ type: 'artcraft:selection-captured', app: 'figcraft' }, 'figcraft')
    ).toBe(true);
    expect(isArtCraftMessage({ type: 'artcraft:ready', app: 'figcraft' }, 'photocraft')).toBe(false);
    expect(isArtCraftMessage({ type: 'other', app: 'figcraft' })).toBe(false);
    expect(isArtCraftMessage(null)).toBe(false);
  });

  it('posts load-file payload to iframe contentWindow', () => {
    const postMessage = vi.fn();
    const fakeIframe = {
      contentWindow: { postMessage },
    } as unknown as HTMLIFrameElement;
    const file = new File(['abc'], 'demo.png', { type: 'image/png' });

    expect(sendFileToArtCraft(fakeIframe, file)).toBe(true);
    expect(postMessage).toHaveBeenCalledWith(
      {
        type: 'artcraft:load-file',
        filename: 'demo.png',
        file,
      },
      '*'
    );
    expect(sendFileToArtCraft(null, file)).toBe(false);
  });

  it('returns non-SVG raster files unchanged', async () => {
    const png = new File(['123'], 'photo.png', { type: 'image/png' });
    const out = await ensureRasterImageFile(png);
    expect(out).toBe(png);
  });
});
