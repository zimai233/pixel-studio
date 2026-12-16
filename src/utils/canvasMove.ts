import type {Node} from '@xyflow/react';
import {computeSmartSnap,type SnapBox} from './canvasSnap';

export function box(n:Node):SnapBox{
  return {id:n.id,...n.position,width:Number(n.style?.width??n.width??200),height:Number(n.style?.height??n.height??150)};
}

// Artboards are flat layers. Capture membership once, before the first movement.
export function movingLayers<N extends Node>(nodes:N[], ids:Set<string>){
  const boards=nodes.filter(n=>ids.has(n.id)&&n.type==='artboardNode'&&!n.data.locked).map(box);
  return nodes.filter(n=>{
    if(ids.has(n.id) && !n.data.locked)return true;
    if(!boards.length || n.type==='artboardNode')return false;
    const r=box(n),x=r.x+r.width/2,y=r.y+r.height/2;
    return boards.some(b=>x>=b.x && x<b.x+b.width && y>=b.y && y<b.y+b.height);
  });
}

export function moveSession(moving:Node[],all:Node[]){
  const origin=new Map(moving.map(n=>[n.id,n.position]));
  const peers=all.filter(n=>!n.hidden&&!origin.has(n.id)).map(box);
  const boxes=moving.map(box);
  const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
  const width=Math.max(...boxes.map(b=>b.x+b.width))-x;
  const height=Math.max(...boxes.map(b=>b.y+b.height))-y;
  return {origin,peers,bounds:{id:'group',x,y,width,height},dx:0,dy:0};
}
export function moveDelta(session:ReturnType<typeof moveSession>,dx:number,dy:number,axis:boolean,threshold:number){
  const horizontal=axis && Math.abs(dx)>=Math.abs(dy);
  const vertical=axis && !horizontal;
  const {bounds,peers}=session;
  const x=bounds.x+(vertical?0:dx),y=bounds.y+(horizontal?0:dy);
  const snap=threshold?computeSmartSnap({...bounds,x,y},peers,threshold):{x,y,guides:[]};
  session.dx=vertical?0:snap.x-bounds.x;
  session.dy=horizontal?0:snap.y-bounds.y;
  return snap.guides.filter(g=>g.axis==='x'?!vertical:!horizontal);
}
