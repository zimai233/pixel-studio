import { useEffect, useRef, useState } from 'react';
import { DiamondPlus, Film, Pause, Play, SkipBack, Trash2 } from 'lucide-react';
import { sample, templates, type Shot } from '../mockup/motion';
import { SpeedCurve } from './SpeedCurve';
import { recordingFormat } from '../mockup/record';

interface Props {
  pauseFilm: {current:()=>void};
  duo: boolean;
  ratio: number;
  setRatio: (value:number)=>void;
  active: boolean;
  videos: HTMLVideoElement[];
  capture: (t: number) => Shot;
  apply: (shot: Shot) => void;
  exportFilm: (duration: number, apply: (t: number) => void) => Promise<void>;
  foldPreview: {current:()=>void};
}

export function Timeline(props: Props) {
  const [preset,setPreset] = useState(props.duo ? '双屏展开' : '界面特写');
  const [keys,setKeys] = useState(templates[preset]);
  const [seconds,setSeconds] = useState(8);
  const [time,setTime] = useState(0);
  const [mode,setMode] = useState<'film'|'media'|'idle'>('idle');
  const [backup,setBackup] = useState<Shot[]>();
  const playId = useRef(0);
  const run = useRef(0);
  const latest = useRef(props);
  latest.current = props;
  const current = keys.findIndex(k=>Math.abs(k.t-time)*seconds < 0.035);
  const stop = () => {
    playId.current++;
    cancelAnimationFrame(run.current);
    setMode('idle');
    latest.current.videos.forEach(v=>v.pause());
  };
  props.pauseFilm.current = stop;
  const seek = (t:number) => {
    for (const v of props.videos) if (v.duration) v.currentTime = t*seconds % v.duration;
  };
  const jump = (t:number, list=keys) => {
    stop();
    seek(t);
    setTime(t);
    props.apply(sample(list,t));
  };
  const start = async (type:'film'|'media'|'export', list=keys, restart=false) => {
    stop();
    const id=playId.current;
    const from = restart || time >= .999 || type==='export' ? 0 : time;
    seek(from);
    try {
      if (type !== 'export') await Promise.all(props.videos.map(v=>v.play()));
      if (id!==playId.current) return;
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
        if (type==='film') latest.current.apply(sample(list,t));
        if (t>=1) stop();
        else run.current=requestAnimationFrame(tick);
      };
      run.current=requestAnimationFrame(tick);
    } catch { if (id===playId.current) stop(); }
  };
  useEffect(()=>{
    if (!props.active) stop();
    return ()=>{ playId.current++; cancelAnimationFrame(run.current); props.videos.forEach(v=>v.pause()); };
  },[props.active,props.videos[0],props.videos[1]]);
  useEffect(()=>{stop();},[props.videos[0],props.videos[1]]);
  const choose = (id:string,play=false) => {
    if(!preset) setBackup(keys);
    const list = id==='原位开合'
      ? templates[id].map(k=>({...props.capture(k.t),fold:k.fold}))
      : templates[id];
    setPreset(id);
    setKeys(list);
    jump(0,list);
    if(play) void start('film',list,true);
  };
  props.foldPreview.current=()=>choose('原位开合',true);
  const save = () => {
    stop();
    const point={...props.capture(time),curve:current>=0?keys[current].curve:sample(keys,time).curve};
    setKeys([...keys.filter((_,i)=>i!==current),point].sort((a,b)=>a.t-b.t));
    setPreset('');
  };
  return <section className="motion">
    <div className="transport">
      <b className="text-xs">运镜</b>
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
      <select aria-label="时长" value={seconds} onChange={e=>{stop();setSeconds(+e.target.value);jump(0);}}>
        {[5,8,10,15,20,30,60].map(n=><option key={n} value={n}>{n} 秒</option>)}
      </select>
      <select aria-label="运镜模板" value={preset} onChange={e=>{
        const id=e.target.value;
        choose(id);
      }}>
        <option value="" disabled>自定义运镜</option>
        {Object.keys(templates).filter(k=>props.duo || (k!=='双屏展开' && k!=='原位开合')).map(k=><option key={k}>{k}</option>)}
      </select>
      <SpeedCurve playing={mode!=='idle'} keys={keys} time={time} seconds={seconds} stop={stop} jump={jump}
        change={list=>{setKeys(list);setPreset('');props.apply(sample(list,time))}}/>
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
    <div className="motion-tip flex items-center gap-3">
      {backup && preset && <button onClick={()=>{setKeys(backup);setPreset('');jump(0,backup);setBackup(undefined)}}>恢复自定义运镜</button>}
      <span>先拖动时间轴，再调整模型并保存关键帧。速度曲线控制两帧间的动作，屏幕视频静音循环。</span>
    </div>
  </section>;
}
