export function designKit(poster:boolean){
  const items:Array<{x:number;y:number;w:number;h:number;data:Record<string,unknown>}>=[];
  const shape=(title:string,x:number,y:number,w:number,h:number,fill:string,r=0,ellipse=false,stroke='transparent',sw=0)=>
    items.push({x,y,w,h,data:{title,shape:ellipse?'ellipse':'rect',fill,stroke,strokeWidth:sw,cornerRadius:r,opacity:1}});
  const text=(t:string,x:number,y:number,w:number,size:number,color:string,bold=false,spacing=0,align='left')=>
    items.push({x:x-8,y:y-8,w:w+16,h:Math.ceil(size*1.25)+16,data:{title:t,text:t,color,fontFamily:'Arial, "Microsoft YaHei", sans-serif',fontSize:size,fontWeight:bold?'bold':'normal',lineHeight:120,letterSpacing:spacing,backgroundColor:'transparent',align}});
  const ink='#191c22',paper='#f6f3e9',red='#fc5033';
  if(poster){
    text('FORM     /     026',44,36,302,19,ink,true,2);
    text('视觉设计展',475,35,198,18,ink,true,3,'right');
    shape('分隔线',44,80,632,2,ink);
    text('Offset',39,80,640,150,ink,true,-8);
    text('形与位移    /    A STUDY OF MOTION',48,267,600,18,ink,true,2);
    shape('日轮',135,326,450,450,red,0,true);
    for(let j=0;j<11;j++){
      shape('轨道 '+(j+1),51+j*24,344+Math.round(j*19),378,245,'transparent',0,true,ink,5);
    }
    shape('焦点',494,480,64,64,paper,0,true);
    shape('分隔线',44,807,632,2,ink);
    text('06.18 — 07.26',44,835,410,42,ink,true,-1);
    text('2026',500,835,174,42,ink,true,-1,'right');
    text('HALL 03     /     10:00 – 18:00',46,908,600,16,ink,true,2);
  }else{
    const dark='#142d28',muted='#617770',lime='#d6fa80';
    text('9:41',26,17,150,14,dark,true);
    text('● ● ●    ▰',258,17,106,13,dark,true,0,'right');
    text('周一，6 月 15 日',24,73,255,13,muted);
    text('今天去哪里？',23,100,306,29,dark,true,-1);
    shape('头像',320,82,46,46,lime,0,true);
    text('M',320,95,46,17,dark,true,0,'center');
    shape('主卡片',20,161,350,321,dark,25);
    text('WEEKEND   /   01',43,188,250,12,lime,true,1.6);
    text('山野漫步',42,221,306,32,'#ffffff',true);
    text('溪谷环线   ·   轻松   ·   4.8 km',43,273,296,14,'#d2e6de');
    shape('日落',233,307,96,96,'#ffba81',0,true);
    for(let i=0;i<6;i++)shape('等高线 '+i,45,312+i*12,168+i*21,64,'transparent',0,true,'#88b6a5',1.5);
    shape('出发按钮',43,403,119,49,lime,25);
    text('查看路线  ↗',43,419,119,14,dark,true,0,'center');
    text('近期行程',24,518,200,20,dark,true);
    text('全部  →',280,524,85,13,muted,false,0,'right');
    for(let i=0;i<2;i++){
      const y=569+i*88;
      shape('行程卡',20,y,350,76,'#ffffff',18);
      shape('日期底色',32,y+11,54,54,i?'#dce9f8':'#ffeece',13);
      text(i?'28':'21',32,y+25,54,20,dark,true,0,'center');
      text(i?'林间骑行':'湖畔露营',102,y+15,205,16,dark,true);
      text(i?'骑行   /   12.5 km':'周末   /   2 天 1 晚',102,y+43,226,12,muted);
      text('›',335,y+22,20,24,muted);
    }
    shape('导航栏',20,765,350,55,dark,28);
    ['探索','行程','我的'].forEach((s,i)=>text(s,30+i*110,784,110,14,i?'#f2f4ef':lime,true,0,'center'));
    shape('底部指示条',136,834,118,4,dark,2);
  }
  return {items,title:poster?'Offset · 展览海报':'山野 · 出行首页',width:poster?720:390,height:poster?960:844,background:poster?paper:'#f2f5ef'};
}
