import { BufferTarget, canEncodeVideo, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny';

function seekFrame(video: HTMLVideoElement, time: number, signal: AbortSignal) {
  const position = time % video.duration;
  if (!video.seeking && Math.abs(video.currentTime - position) < .0001) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked',finish);
      signal.removeEventListener('abort',finish);
      if (video.seeking && !signal.aborted) reject(Error('视频定位超时'));
      else resolve();
    };
    const timer = window.setTimeout(finish, 6000);
    signal.addEventListener('abort',finish,{once:true});
    video.addEventListener('seeked',finish,{once:true});
    video.currentTime = position;
  });
}

export async function encodeFilm(canvas: HTMLCanvasElement, videos: HTMLVideoElement[], duration: number,
  render: (t:number)=>void, signal: AbortSignal) {
  const fps = 30;
  const {width,height} = canvas;
  if (!await canEncodeVideo('avc',{width,height})) return null;
  const target = new BufferTarget();
  const output = new Output({format:new Mp4OutputFormat(),target});
  const source = new CanvasSource(canvas,{codec:'avc',bitrate:10_000_000});
  output.addVideoTrack(source,{frameRate:fps});
  videos.forEach(v=>v.pause());
  await output.start();
  try {
    const count = Math.round(duration*fps);
    for (let i=0; i<count; i++) {
      signal.throwIfAborted();
      await Promise.all(videos.map(v=>seekFrame(v,i/fps,signal)));
      signal.throwIfAborted();
      render(i/(count-1));
      await source.add(i/fps,1/fps);
      if (i%4===0) await new Promise(resolve=>setTimeout(resolve,0));
    }
    await output.finalize();
    return new Blob([target.buffer!],{type:'video/mp4'});
  } finally {
    if (output.state==='started') await output.cancel();
  }
}
