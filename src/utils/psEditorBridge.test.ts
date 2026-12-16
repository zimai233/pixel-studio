import { describe, expect, it } from 'vitest';
import {
  PS_EDITOR_BRIDGE_KEY,
  buildExportFileName,
  buildPsEditorUrl,
  getPsEditorBridge,
  isPsEditorReadyMessage,
  isPsEditorStateMessage,
  type PsEditorBridgeApi,
} from './psEditorBridge';

describe('psEditorBridge', () => {
  it('builds relative editor url with default zh lang and theme', () => {
    expect(buildPsEditorUrl()).toBe('./ps-editor/index.html?lang=zh&theme=light');
    expect(buildPsEditorUrl('./ps-editor/index.html', { lang: 'en', theme: 'dark' })).toBe(
      './ps-editor/index.html?lang=en&theme=dark'
    );
    expect(buildPsEditorUrl('./ps-editor/index.html?v=1', { theme: 'dark' })).toBe(
      './ps-editor/index.html?v=1&lang=zh&theme=dark'
    );
  });

  it('validates ready and state postMessage payloads', () => {
    const validInfo = {
      width: 1200,
      height: 800,
      layerCount: 2,
      transparent: true,
      theme: 'light',
      lang: 'zh',
    };

    expect(isPsEditorReadyMessage({ type: 'ps-editor:ready', info: validInfo })).toBe(true);
    expect(isPsEditorStateMessage({ type: 'ps-editor:state', info: validInfo })).toBe(true);
    expect(isPsEditorReadyMessage({ type: 'ps-editor:state', info: validInfo })).toBe(false);
    expect(isPsEditorReadyMessage({ type: 'ps-editor:ready', info: { width: '1200' } })).toBe(false);
    expect(isPsEditorReadyMessage(null)).toBe(false);
  });

  it('returns null when iframe or bridge is missing or unready', () => {
    expect(getPsEditorBridge(null)).toBeNull();

    const unreadyIframe = {
      contentWindow: {
        [PS_EDITOR_BRIDGE_KEY]: { isReady: () => false },
      },
    } as unknown as HTMLIFrameElement;
    expect(getPsEditorBridge(unreadyIframe)).toBeNull();

    const readyBridge = { isReady: () => true } as PsEditorBridgeApi;
    const readyIframe = {
      contentWindow: {
        [PS_EDITOR_BRIDGE_KEY]: readyBridge,
      },
    } as unknown as HTMLIFrameElement;
    expect(getPsEditorBridge(readyIframe)).toBe(readyBridge);
  });

  it('formats export file names safely', () => {
    expect(buildExportFileName('ps-edited', 'png')).toMatch(/^ps-edited-\d+\.png$/);
    expect(buildExportFileName('bad/name!', 'webp')).toMatch(/^badname-\d+\.webp$/);
  });
});
