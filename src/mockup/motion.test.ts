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
