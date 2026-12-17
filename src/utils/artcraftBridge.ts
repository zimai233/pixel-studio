export type ArtCraftAppKind = 'photocraft' | 'figcraft';

export interface ArtCraftReadyMessage {
  type: 'artcraft:ready';
  app: ArtCraftAppKind;
}

export interface ArtCraftExportedMessage {
  type: 'artcraft:exported';
  app: ArtCraftAppKind;
  filename: string;
  mimeType: string;
  file: File;
}

export interface ArtCraftFileLoadedMessage {
  type: 'artcraft:file-loaded';
  app: ArtCraftAppKind;
  filename: string;
}

export interface ArtCraftErrorMessage {
  type: 'artcraft:error';
  app: ArtCraftAppKind;
  message: string;
}

export type ArtCraftBridgeMessage =
  | ArtCraftReadyMessage
  | ArtCraftExportedMessage
  | ArtCraftFileLoadedMessage
  | ArtCraftErrorMessage;

export function isArtCraftMessage(
  data: unknown,
  expectedApp?: ArtCraftAppKind
): data is ArtCraftBridgeMessage {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (
    d.type !== 'artcraft:ready' &&
    d.type !== 'artcraft:exported' &&
    d.type !== 'artcraft:file-loaded' &&
    d.type !== 'artcraft:error'
  ) {
    return false;
  }
  if (d.app !== 'photocraft' && d.app !== 'figcraft') return false;
  if (expectedApp && d.app !== expectedApp) return false;
  return true;
}

export function sendFileToArtCraft(
  iframe: HTMLIFrameElement | null,
  file: File
): boolean {
  const win = iframe?.contentWindow;
  if (!win) return false;
  win.postMessage(
    {
      type: 'artcraft:load-file',
      filename: file.name,
      file,
    },
    '*'
  );
  return true;
}
