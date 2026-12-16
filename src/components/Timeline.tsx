import { useEffect, useRef, useState } from 'react';
import { DiamondPlus, Film, Pause, Play, SkipBack, Trash2 } from 'lucide-react';
import { sample, templates, type Shot } from '../mockup/motion';
import { recordingFormat } from '../mockup/record';

interface Props {
  duo: boolean;
  ratio: number;
  setRatio: (value:number)=>void;
  active: boolean;
  videos: HTMLVideoElement[];
  capture: (t: number) => Shot;
  apply: (shot: Shot) => void;
  exportFilm: (duration: number, apply: (t: number) => void) => Promise<void>;
  stopFold: () => void;
}

export function Timeline(props: Props) {
  const [preset,setPreset] = useState(props.duo ? '双屏展开' : '界面特写');
  const [keys,setKeys] = useState(templates[preset]);
  const [seconds,setSeconds] = useState(8);
  const [time,setTime] = useState(0);
  const [mode,setMode] = useState<'film'|'media'|'idle'>('idle');
  const run = useRef(0);
  const latest = useRef(props);
  latest.current = props;
  const current = keys.findIndex(k=>Math.abs(k.t-time)*seconds < 0.035);
  const stop = () => {
    cancelAnimationFrame(run.current);
    setMode('idle');
    latest.current.videos.forEach(v=>v.pause());
  };
  const seek = (t:number) => {
    for (const v of props.videos) if (v.duration) v.currentTime = t*seconds % v.duration;
  };
  const jump = (t:number, list=keys) => {
    props.stopFold();
    stop();
    seek(t);
    setTime(t);
    props.apply(sample(list,t));
  };
  const start = async (type:'film'|'media'|'export') => {
    props.stopFold();
    stop();
    const from = time >= .999 || type==='export' ? 0 : time;
    seek(from);
    try {
      if (type !== 'export') await Promise.all(props.videos.map(v=>v.play()));
      if (type==='export') {
        await props.exportFilm(seconds,t=>props.apply(sample(keys,t)));
        stop();
        seek(time);
        return;
      }
      setMode(type);
      const origin = performance.now();
      const tick = (now:number) => {
        const t = Math.min(1,from+(now-origin)/(1000*seconds));
        setTime(t);
        if (type==='film') latest.current.apply(sample(keys,t));
        if (t>=1) stop();
        else run.current=requestAnimationFrame(tick);
      };
      run.current=requestAnimationFrame(tick);
    } catch { stop(); }
  };
  useEffect(()=>{
    if (!props.active) stop();
    return ()=>{ cancelAnimationFrame(run.current); props.videos.forEach(v=>v.pause()); };
  },[props.active,props.videos[0],props.videos[1]]);
  useEffect(()=>{stop();},[props.videos[0],props.videos[1]]);
  const save = () => {
    stop();
    const point=props.capture(time);
    setKeys([...keys.filter((_,i)=>i!==current),point].sort((a,b)=>a.t-b.t));
    setPreset('');
  };
  return <section className="motion">
    <div className="transport">
      <button title="回到起点" onClick={()=>jump(0)}><SkipBack size={14}/></button>
      <button className="play" onClick={()=>mode==='idle'?void start('film'):stop()}>
        {mode==='idle'?<Play size={13} fill="currentColor"/>:<Pause size={13}/>}{mode==='idle'?'播放运镜':'暂停'}
      </button>
      <output>{(time*seconds).toFixed(2)}s</output>
      <select aria-label="画幅" value={props.ratio} onChange={e=>{stop();props.setRatio(+e.target.value);}}>
        <option value={0}>自适应</option>
        <option value={16/9}>横屏 16:9</option>
        <option value={9/16}>竖屏 9:16</option>
        <option value={1}>方形 1:1</option>
      </select>
      <select aria-label="时长" value={seconds} onChange={e=>{stop();setSeconds(+e.target.value);setTime(0);seek(0);}}>
        {[5,8,10,15,20,30,60].map(n=><option key={n} value={n}>{n} 秒</option>)}
      </select>
      <select aria-label="运镜模板" value={preset} onChange={e=>{
        const id=e.target.value;
        setPreset(id);setKeys(templates[id]);jump(0,templates[id]);
      }}>
        <option value="" disabled>自定义运镜</option>
        {Object.keys(templates).filter(k=>props.duo || k!=='双屏展开').map(k=><option key={k}>{k}</option>)}
      </select>
      <button onClick={save}><DiamondPlus size={15}/>{current<0?'添加关键帧':'更新关键帧'}</button>
      <button title="删除当前关键帧" disabled={current<0||keys.length<2} onClick={()=>{
        stop();setKeys(keys.filter((_,i)=>i!==current));setPreset('');
      }}><Trash2 size={14}/></button>
      {!!props.videos.length && <button onClick={()=>mode==='media'?stop():void start('media')}>仅播素材</button>}
      <button className="export-film" disabled={!recordingFormat()} onClick={()=>void start('export')}>
        <Film size={14}/>导出宣传片</button>
    </div>
    <div className="track">
      {[0,.25,.5,.75,1].map(t=><span key={t} style={{left:t*100+'%'}}>{t*seconds}s</span>)}
      <input aria-label="时间轴" type="range" step=".001" min={0} max={1} value={time} onChange={e=>jump(+e.target.value)}/>
      {keys.map(k=><button key={k.t} title={'关键帧 '+(k.t*seconds).toFixed(2)+'s'}
        style={{left:k.t*100+'%'}} onClick={()=>jump(k.t)}/>)}
      <i style={{left:time*100+'%'}}/>
    </div>
    <div className="motion-tip">拖动旋转 · 滚轮缩放 · 右键拖动平移 · 在当前时间保存镜头和开合角度　/　视频素材静音循环，按画布比例导出</div>
  </section>;
}
