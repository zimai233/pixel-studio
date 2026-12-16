import type {Node,Edge,Viewport} from '@xyflow/react';

type Snapshot={nodes:Node[];edges:Edge[];viewport:Viewport};
function openDraft(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('pixel-studio-canvas',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('draft');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
}

export async function draft(snapshot?:Snapshot){
  const db=await openDraft();
  try{
    return await new Promise<Snapshot|undefined>((resolve,reject)=>{
      const tx=db.transaction('draft',snapshot?'readwrite':'readonly');
      const store=tx.objectStore('draft');
      if(snapshot){
        const nodes=snapshot.nodes.map(({id,type,position,zIndex,hidden,style,data})=>({
          id,type,position,zIndex,hidden,style,
          data:Object.fromEntries(Object.entries(data).filter(([k,v])=>
            typeof v!=='function' && !['url','uiTheme','activeInlineTool','isCropping'].includes(k)))
        }));
        store.put({...snapshot,nodes},'current');
      }
      const request=snapshot?null:store.get('current');
      tx.oncomplete=()=>resolve(request?.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}
