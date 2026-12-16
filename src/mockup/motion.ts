export type Curve = readonly [number,number,number,number];
export const curves:Record<string,Curve> = {
  '平滑': [1/3,0,2/3,1],
  '线性': [0,0,1,1],
  '缓入': [.42,0,1,1],
  '缓出': [0,0,.58,1],
  '缓入缓出': [.42,0,.58,1],
  '快速起步': [.16,1,.3,1],
  '强缓动': [.85,0,.15,1],
};

// Solve the horizontal (time) component before evaluating vertical progress.
export function easeAt(p:number,[x1,y1,x2,y2]:Curve) {
  if (p<=0 || p>=1) return Math.max(0, Math.min(1,p));
  const cubic=(t:number,a:number,b:number)=>3*(1-t)*t*((1-t)*a+t*b)+t*t*t;
  if(x1===y1 && x2===y2) return p;
  if(x1===1/3 && x2===2/3) return cubic(p,y1,y2);
  let lo=0,hi=1;
  for(let i=0;i<24;i++) {
    const u=(lo+hi)/2;
    if(cubic(u,x1,x2)<p) lo=u;
    else hi=u;
  }
  return cubic((lo+hi)/2,y1,y2);
}

export type Shot = { curve?: Curve; t: number; yaw: number; pitch: number; zoom: number; x: number; y: number; z: number; fold: number };
const point = (t:number, yaw:number, pitch:number, zoom:number, fold=180, x=0, y=0): Shot =>
  ({ t, yaw, pitch, zoom, fold, x, y, z:0 });

export const templates: Record<string, Shot[]> = {
  '界面特写': [point(0, -20, 8, 0.96), point(.35, 0, 0, 1.23), point(.75, 0, 0, 1.23), point(1, 14, -4, 1)],
  '轻柔环绕': [point(0,-32,9,1), point(.5,0,0,1.1), point(1,32,9,1)],
  '纵向扫屏': [point(0,0,0,1), point(.27,0,0,1.65,180,0,.68), point(.76,0,0,1.65,180,0,-.68), point(1,0,0,1)],
  '固定正视': [point(0,0,0,1.08), point(1,0,0,1.08)],
  '原位开合': [point(0,0,0,1,0), point(.5,0,0,1,180), point(1,0,0,1,0)],
  '双屏展开': [point(0,8,4,1.22,0), point(.22,0,0,1.18,0), point(.55,0,0,1.08), point(.86,0,0,1.08), point(1,-16,5,1)],
};

export function sample(keys: Shot[], t: number): Shot {
  const i = keys.findIndex(k => k.t >= t);
  if (i <= 0) return { ...keys[i === 0 ? 0 : keys.length - 1], t };
  const a = keys[i - 1], b = keys[i];
  const p = (t - a.t) / (b.t - a.t);
  const ease = easeAt(p,a.curve ?? curves.平滑);
  const out = { ...a, t };
  for (const k of ['yaw','pitch','zoom','x','y','z','fold'] as const) {
    let delta = b[k] - a[k];
    if (k === 'yaw') delta -= Math.round(delta / 360) * 360;
    out[k] += delta * ease;
  }
  return out;
}
