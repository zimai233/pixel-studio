import type { WebGLRenderer, Scene, Camera } from 'three';

const formats = ['video/mp4;codecs=avc1.42E01F', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4'];

export function recordingFormat() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function'
    ? formats.find(type => MediaRecorder.isTypeSupported(type)) : undefined;
}

// Composite into a fixed-size, opaque canvas. Keep the live WebGL viewport and
// PNG export resolution independent of the video encoder.
export async function recordFold(renderer: WebGLRenderer, scene: Scene, camera: Camera,
  fold: (degrees: number) => void, background: string, onProgress: (value: number) => void,
  signal: AbortSignal) {
  const mimeType = recordingFormat();
  if (!mimeType) throw Error('当前浏览器不支持录制');
  const source = renderer.domElement;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1280 / Math.max(source.width, source.height));
  canvas.width = 2 * Math.max(1, Math.round(source.width * scale / 2));
  canvas.height = 2 * Math.max(1, Math.round(source.height * scale / 2));
  const ctx = canvas.getContext('2d', {alpha:false})!;
  const stream = canvas.captureStream(30);
  let frame = 0;
  try {
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
    const chunks: Blob[] = [];
    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => reject(Error('无法编码视频'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      const stop = () => {
        if (recorder.state !== 'inactive') recorder.stop();
      };
      signal.addEventListener('abort', stop, { once: true });
      let start: number | undefined;
      const render = (now: number) => {
        if (signal.aborted) return;
        start ??= now;
        const t = Math.min(1, (now - start) / 5400);
        fold(90 - 90 * Math.cos(2 * Math.PI * t));
        renderer.render(scene, camera);
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        onProgress(Math.round(t * 100));
        if (t === 1) window.setTimeout(stop, 160);
        else frame = requestAnimationFrame(render);
      };
      recorder.start();
      frame = requestAnimationFrame(render);
    });
    if (signal.aborted) return;
    if (!blob.size) throw Error('录制文件为空');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'iPhone-Duo-' + Date.now() + (mimeType.startsWith('video/mp4') ? '.mp4' : '.webm');
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  } finally {
    cancelAnimationFrame(frame);
    stream.getTracks().forEach(track => track.stop());
  }
}
