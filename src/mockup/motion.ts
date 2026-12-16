export type Shot = { t: number; yaw: number; pitch: number; zoom: number; x: number; y: number; z: number; fold: number };
const point = (t:number, yaw:number, pitch:number, zoom:number, fold=180, x=0, y=0): Shot =>
  ({ t, yaw, pitch, zoom, fold, x, y, z:0 });

export const templates: Record<string, Shot[]> = {
  '界面特写': [point(0, -20, 8, 0.96), point(.35, 0, 0, 1.23), point(.75, 0, 0, 1.23), point(1, 14, -4, 1)],
  '轻柔环绕': [point(0,-32,9,1), point(.5,0,0,1.1), point(1,32,9,1)],
  '纵向扫屏': [point(0,0,0,1), point(.27,0,0,1.65,180,0,.68), point(.76,0,0,1.65,180,0,-.68), point(1,0,0,1)],
  '固定正视': [point(0,0,0,1.08), point(1,0,0,1.08)],
  '双屏展开': [point(0,8,4,1.22,0), point(.22,0,0,1.18,0), point(.55,0,0,1.08), point(.86,0,0,1.08), point(1,-16,5,1)],
};

export function sample(keys: Shot[], t: number): Shot {
  const i = keys.findIndex(k => k.t >= t);
  if (i <= 0) return { ...keys[i === 0 ? 0 : keys.length - 1], t };
  const a = keys[i - 1], b = keys[i];
  const p = (t - a.t) / (b.t - a.t);
  const ease = p*p*(3-2*p);
  const out = { ...a, t };
  for (const k of ['yaw','pitch','zoom','x','y','z','fold'] as const) {
    let delta = b[k] - a[k];
    if (k === 'yaw') delta -= Math.round(delta / 360) * 360;
    out[k] += delta * ease;
  }
  return out;
}
