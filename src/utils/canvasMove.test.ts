import {test,expect} from 'vitest';
import {movingLayers,moveSession,moveDelta} from './canvasMove';
import {computeAlignedPositions} from './canvasLayout';
import {designKit} from './designKits';
const layer=(id:string,x:number,y:number,width=20,height=20,type='vectorNode')=>({
  id,type,position:{x,y},width,height,data:{locked:false}
});
test('board moves its contents once, without absorbing neighbours',()=>{
  const all=[layer('frame',0,0,300,200,'artboardNode'),layer('inside',28,32),layer('outside',500,50)];
  const moving=movingLayers(all,new Set(['frame','inside']));
  expect(moving.map(n=>n.id)).toEqual(['frame','inside']);
  expect(moveSession(moving,all).peers.map(p=>p.id)).toEqual(['outside']);
});
test('group snapping respects axis lock and temporary snap override',()=>{
  const items=[layer('a',0,0),layer('b',40,0)];
  const session=moveSession(items,[...items,layer('c',100,3)]);
  moveDelta(session,37,12,true,5);
  expect([session.dx,session.dy]).toEqual([40,0]);
  moveDelta(session,37,12,false,0);
  expect([session.dx,session.dy]).toEqual([37,12]);
});
test('horizontal distribution accounts for unequal item widths',()=>{
  const result=computeAlignedPositions([layer('a',0,0,40),layer('b',44,10),layer('c',120,15)],'space-x');
  expect(result.b).toEqual({x:70,y:10});
  expect(result.c.x).toBe(120);
});
test('starter designs fit the export region and use editable shapes and text',()=>{
  for(const poster of [true,false]){
    const design=designKit(poster);
    expect(design.items.some(i=>i.data.text)).toBe(true);
    expect(design.items.some(i=>i.data.shape)).toBe(true);
    for(const item of design.items){
      expect(item.x+item.w).toBeLessThanOrEqual(design.width);
      expect(item.y+item.h).toBeLessThanOrEqual(design.height);
    }
  }
});
