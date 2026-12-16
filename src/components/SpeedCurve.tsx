import { useEffect, useRef, useState } from 'react';
import { Spline, X } from 'lucide-react';
import { curves, type Curve, type Shot } from '../mockup/motion';

type Props = {
  playing: boolean;
  keys: Shot[];
  time: number;
  seconds: number;
  stop: ()=>void;
  change: (keys:Shot[])=>void;
  jump: (t:number)=>void;
};
export function SpeedCurve({playing,keys,time,seconds,stop,change,jump}:Props) {
  const [open,setOpen]=useState(false);
  useEffect(()=>{if(playing)setOpen(false)},[playing]);
  const svg=useRef<SVGSVGElement>(null);
  const next=keys.findIndex(k=>k.t>time+.000001);
  const index=Math.max(0,next<0?keys.length-2:next-1);
  const curve=keys[index].curve ?? curves.平滑;
  const [x1,y1,x2,y2]=curve;
  const label=Object.keys(curves).find(k=>curves[k].every((v,i)=>curve[i]===v)) ?? '自定义';
  const update=(value:Curve,all=false)=>{
    stop();
    change(keys.map((k,i)=>all||i===index?{...k,curve:value}:k));
  };
  const point=(i:number,x:number,y:number)=>{
    const clamp=(n:number)=>Math.min(1,Math.max(0,Math.round(n*100)/100));
    update(i===0?[clamp(x),clamp(y),x2,y2]:[x1,y1,clamp(x),clamp(y)]);
  };
  if(keys.length<2) return null;
  return <>
    <button aria-expanded={open} aria-label="速度曲线" onClick={()=>{stop();setOpen(!open)}}>
      <Spline size={15}/>速度曲线
    </button>
    {open && <div role="group" aria-label="编辑速度曲线" className="curve-editor" onKeyDown={e=>{if(e.key==='Escape')setOpen(false)}}>
      <div className="flex items-center justify-between"><b>速度曲线 · {label}</b>
        <button aria-label="关闭曲线" onClick={()=>setOpen(false)}><X size={14}/></button></div>
      <select aria-label="运镜片段" value={index} onChange={e=>jump(keys[+e.target.value].t)}>
        {keys.slice(0,-1).map((k,i)=><option key={k.t} value={i}>第 {i+1} 段　{(seconds*k.t).toFixed(2)} – {(seconds*keys[i+1].t).toFixed(2)} 秒</option>)}
      </select>
      <div className="curve-grid">
        <svg ref={svg} viewBox="0 0 100 100" aria-label="横轴时间，纵轴动作进度">
          <path d="M0 100 L100 0" stroke="#cfcee4" strokeDasharray="3 3"/>
          <path d={`M0 100 L${x1*100} ${100-y1*100} M100 0 L${x2*100} ${100-y2*100}`} stroke="#aba8da"/>
          <path d={`M0 100 C${x1*100} ${100-y1*100} ${x2*100} ${100-y2*100} 100 0`} stroke="#6258ee" strokeWidth="1.8" fill="none"/>
          {[[x1,y1],[x2,y2]].map(([x,y],i)=><circle key={i} cx={x*100} cy={100-y*100} r={4.5} tabIndex={0}
            aria-label={'控制点'+(i+1)} fill={i?'#e58459':'#635bdf'} stroke="white"
            onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={e=>{
              if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
              const rect=svg.current!.getBoundingClientRect();
              point(i,(e.clientX-rect.left)/rect.width,1-(e.clientY-rect.top)/rect.height);
            }}
            onKeyDown={e=>{
              if(!e.key.startsWith('Arrow'))return;
              e.preventDefault();
              point(i,x+({ArrowRight:.01,ArrowLeft:-.01}[e.key]??0),y+({ArrowUp:.01,ArrowDown:-.01}[e.key]??0));
            }}/>)}
        </svg>
        <div>{Object.keys(curves).map(k=><button key={k} aria-pressed={k===label} onClick={()=>update(curves[k])}>{k}</button>)}</div>
      </div>
      <p>拖动两点改变速度。横轴为时间，纵轴为动作进度。</p>
      <button className="play" onClick={()=>update(curve,true)}>将此曲线应用到全部片段</button>
    </div>}
  </>
}
