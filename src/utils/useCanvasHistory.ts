import {useCallback, useLayoutEffect, useRef, useState} from 'react';
import type {Edge, Node} from '@xyflow/react';

const transient = new Set(['uiTheme','isCropping','activeInlineTool']);
function different(a:Node,b:Node) {
  if (a===b) return false;
  if(a.id!==b.id || a.hidden!==b.hidden || a.zIndex!==b.zIndex ||
    a.position.x!==b.position.x || a.position.y!==b.position.y ||
    a.style?.width!==b.style?.width || a.style?.height!==b.style?.height) return true;
  return a.data!==b.data && [...Object.keys(a.data),...Object.keys(b.data)]
    .some(k=>!transient.has(k) && a.data[k]!==b.data[k]);
}

export function useCanvasHistory<N extends Node>(nodes:N[],edges:Edge[],setNodes:(n:N[])=>void,setEdges:(e:Edge[])=>void){
  type Page={nodes:N[];edges:Edge[]};
  const cursor=useRef<Page>({nodes,edges});
  const past=useRef<Page[]>([]), future=useRef<Page[]>([]);
  const gesture=useRef(0), last=useRef({gesture:-1,at:0,ids:''});
  const [,refresh]=useState(0);
  useLayoutEffect(()=>{
    const begin=()=>{gesture.current++};
    window.addEventListener('pointerdown',begin,true);
    return ()=>window.removeEventListener('pointerdown',begin,true);
  },[]);
  useLayoutEffect(()=>{
    if(nodes.some(n=>n.dragging || n.resizing)) return;
    const old=cursor.current;
    cursor.current={nodes,edges};
    const structural=old.nodes.length!==nodes.length || nodes.some((n,i)=>old.nodes[i].id!==n.id);
    const ids=structural?'':nodes.filter((n,i)=>different(n,old.nodes[i])).map(n=>n.id).join(',');
    if(!structural && !ids && edges===old.edges)return;
    const at=performance.now();
    if(structural || !ids || ids!==last.current.ids || gesture.current!==last.current.gesture || at-last.current.at>550){
      past.current.push(old);
      if(past.current.length>80)past.current.shift();
    }
    last.current={gesture:gesture.current,at,ids};
    future.current=[];
    refresh(i=>i+1);
  },[nodes,edges]);
  const travel=useCallback((redo=false)=>{
    const page=(redo?future:past).current.pop();
    if(!page)return;
    (redo?past:future).current.push(cursor.current);
    cursor.current=page;
    gesture.current++;
    setNodes(page.nodes);
    setEdges(page.edges);
  },[setNodes,setEdges]);
  return {travel,canUndo:past.current.length>0,canRedo:future.current.length>0};
}
