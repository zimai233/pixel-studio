import { expect, test } from 'vitest';
import { templates, sample } from './motion';

test('templates span the clip in order and hold outside their range', () => {
  for (const keys of Object.values(templates)) {
    expect(keys[0].t).toBe(0);
    expect(keys[keys.length-1]?.t).toBe(1);
    keys.slice(1).forEach((k,i)=>expect(k.t).toBeGreaterThan(keys[i].t));
    expect(sample(keys,-1)).toEqual({...keys[0],t:-1});
    expect(sample(keys,2)).toEqual({...keys[keys.length-1],t:2});
  }
});

test('Duo opens smoothly from the cover to the inner display', () => {
  const keys = templates['双屏展开'];
  expect(sample(keys,.1).fold).toBe(0);
  expect(sample(keys,.385).fold).toBeCloseTo(90);
  expect(sample(keys,.6).fold).toBe(180);
});

test('orbit crosses the back along the shortest path and preserves pan depth', () => {
  const [a,b]=templates['固定正视'];
  const mid=sample([{...a,yaw:170},{...b,yaw:-170,z:2}],.5);
  expect(mid.yaw).toBe(180);
  expect(mid.z).toBe(1);
});
test('speed curves solve time independently of progress', async () => {
  const {easeAt,curves}=await import('./motion');
  for(const c of Object.values(curves)){
    expect(easeAt(0,c)).toBe(0);
    expect(easeAt(1,c)).toBe(1);
  }
  expect(easeAt(.25,curves.线性)).toBeCloseTo(.25,5);
  expect(easeAt(.5,curves.缓入)).toBeLessThan(.4);
  expect(easeAt(.5,curves.缓出)).toBeGreaterThan(.6);
  expect(easeAt(.5,curves.快速起步)).toBeGreaterThan(.9);
});
test('only the outgoing segment follows a keyframe curve',()=>{
  const keys=templates['轻柔环绕'];
  const custom=keys.map((k,i)=>i?k:{...k,curve:[.16,1,.3,1] as const});
  expect(sample(custom,.25).yaw).toBeGreaterThan(sample(keys,.25).yaw);
  expect(sample(custom,.75).yaw).toBe(sample(keys,.75).yaw);
});
