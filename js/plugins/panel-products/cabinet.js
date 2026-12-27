/** 04 drawer cabinet: five open-ended panels; the drawers are ordinary finger boxes. */
import {fingerSegmentCount} from '../box-maker/finger-geometry.js';
import {addSheet,addBox,fingerSettings,setProduct,upright,place,cutBox,setCuts,finite,fmt,fail,emptyWork,freshIds,FLAT,LEFT,RIGHT} from './common.js';
import {joinDrawer} from './joins.js';

export const DEFAULTS=Object.freeze({l:120,w:80,h:50,t:3,c:.15,s:1,u:3,b:4,frameT:3,r:30,drawers:1,drawer1:1,drawer2:1,open1:0,open2:0});
export function cabinetSize(p){
 const box={width:p.l+2*p.t,depth:p.w+2*p.t,height:p.h+p.t},T=p.frameT,level=box.height+p.u;
 return {box,T,level,inner:box.width+2*p.s,width:box.width+2*p.s+2*T,depth:box.depth+p.b,height:2*level+3*T,maxOpen:box.depth-p.r};
}
export function normalize(settings={}){
 const p={...DEFAULTS,...settings};
 if(p.drawers===0)p.drawer1=p.drawer2=0;
 return p;
}
export function error(p){
 const bad=finite(p,Object.keys(DEFAULTS));
 if(bad)return `請輸入有效數值：${bad}。`;
 for(const [k,name] of [['s','左右側隙'],['u','頂隙'],['b','後方餘量']])if(p[k]<0||p[k]>50)return p[k]<0?`${name}小於 0，差 ${fmt(-p[k])} mm。`:`${name}不可超過 50 mm。`;
 if(p.frameT<2.5||p.frameT>3.5)return '櫃板厚須為 2.5–3.5 mm。';
 const g=cabinetSize(p);
 if(p.r<=0||p.r>g.box.depth)return `最小支承重疊量須在 0 到抽屜深 ${fmt(g.box.depth)} mm 之間。`;
 for(const level of [1,2]){const open=p['open'+level];if(open<0||open>g.maxOpen+1e-7)return `第 ${level} 層拉出量 ${fmt(open)} mm 超出 0–${fmt(g.maxOpen)} mm。`;}
 return '';
}
/** The five panels, mounted and slotted; base is the root. */
function shell(work,p,ids,origin){
 const g=cabinetSize(p),T=g.T,c=p.c,W=g.width,D=g.depth,zs=g.level+T,top=2*zs,half=(T+c)/2,parts={};
 for(const [item,l,w] of [['cabBase',W,D],['cabTop',W,D],['cabL',D,g.height],['cabR',D,g.height],['cabShelf',W,D]]){
  const r=addSheet(work,{item,l,w,t:T,ids,origin,color:'#8d9db6'});if(!r.ok)return r;
  parts[item]=r.comp;
 }
 const {cabBase,cabTop,cabL,cabR,cabShelf}=parts,x=(W-T)/2;
 for(const [child,host,R,at] of [[cabL,cabBase,LEFT,[-x,0,zs]],[cabR,cabBase,RIGHT,[x,0,zs]],[cabTop,cabBase,FLAT,[0,0,top]],[cabShelf,cabBase,FLAT,[0,0,zs]]]){
  const r=place(work,work.comps.find(q=>q.id===child.id),host,R,at);if(!r.ok)return r;
 }
 const n=fingerSegmentCount(D),seg=D/n,root=cabBase;
 const rows=parity=>Array.from({length:n},(_,i)=>i).filter(i=>i%2===parity).map(i=>[-D/2+i*seg-c/2,-D/2+(i+1)*seg+c/2]);
 const cuts={[cabBase.id]:[],[cabTop.id]:[],[cabL.id]:[],[cabR.id]:[],[cabShelf.id]:[]};
 const cut=(comp,box,src)=>cuts[comp.id].push(cutBox(work,comp,root,box,src.id));
 for(const [side,sign] of [[cabL,-1],[cabR,1]]){
  const edge=sign>0?[W/2-T,W]:[-W,-W/2+T];
  for(const y of rows(1))for(const plate of [cabBase,cabTop])cut(plate,{x:edge,y},side);
  for(const y of rows(0)){cut(side,{y,z:[-D,T/2]},cabBase);cut(side,{y,z:[top-T/2,top+D]},cabTop);}
  cut(side,{y:[-D,0],z:[zs-half,zs+half]},cabShelf);
  cut(cabShelf,{x:edge,y:[0,D]},side);
 }
 for(const [id,list] of Object.entries(cuts)){const r=setCuts(work,id,list);if(!r.ok)return r;}
 return {ok:true,rootPart:cabBase.id};
}
export function buildCabinet(settings,{ids={},origin={x:0,y:0}}={}){
 const p=normalize(settings),problem=error(p);if(problem)return fail(problem);
 let work=emptyWork(p.frameT);
 const made=shell(work,p,ids,origin);if(!made.ok)return made;
 const {open1,open2,drawers,...stored}=p;
 upright(work,work.comps.find(c=>c.id===made.rootPart));
 setProduct(work.comps.find(c=>c.id===made.rootPart),'cabinet',{...stored,drawers:0,drawer1:0,drawer2:0});
 for(const level of [1,2])if(p['drawer'+level]){
  const box=addBox(work,fingerSettings(p),'drawer'+level,{ids,origin});if(!box.ok)return box;
  const joined=joinDrawer(work,{cabinetRoot:made.rootPart,boxRoot:box.comp.id,level,open:p['open'+level]});
  if(!joined.ok)return joined;
  work=joined.work;
 }
 return {ok:true,work,rootPart:made.rootPart,settings:p};
}
