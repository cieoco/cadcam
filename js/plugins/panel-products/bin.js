/** Open-front parts bin (SDD-PANEL-TENON 8). Front lip and back pass through the sloped sides, the
 * sides pass through the base. Frame coordinates: origin at the base centre, +y to the front, z up. */
import {setProduct,upright,place,placeAt,finite,fmt,fail,emptyWork,LEFT,UPRIGHT} from './common.js';
import {rect,tenonBoard,addShaped} from './tenon.js';

export const DEFAULTS=Object.freeze({w:100,d:140,h:90,lip:35,t:3.2,c:.15,round:10});
export const normalize=(settings={})=>({...DEFAULTS,...settings});
const END=10,RIM=8,SHOULDER=7;
export function binSize(p){
 const T=p.t;
 return {T,L:p.d+2*T+2*END,W:p.w+2*T+2*RIM,x:(p.w+T)/2,y:(p.d+T)/2,foot:Math.min(28,p.d/5),footY:p.d/4,lipTab:p.lip-2*SHOULDER,backTab:p.h*.5};
}
export function error(p){
 const bad=finite(p,Object.keys(DEFAULTS));
 if(bad)return `請輸入有效數值：${bad}。`;
 if(p.t<2.5||p.t>3.5)return '板厚須為 2.5–3.5 mm。';
 if(p.c<0||p.c>1)return '配合總間隙須為 0–1 mm。';
 if(p.w<40||p.w>300)return '內寬須為 40–300 mm。';
 if(p.d<70||p.d>300)return '內深須為 70–300 mm。';
 if(p.h<50||p.h>200)return '後板高須為 50–200 mm。';
 if(p.lip<26||p.lip>p.h-20)return `前擋高須為 26–${fmt(p.h-20)} mm，斜口才成形。`;
 if(p.round<3||p.round>15)return '圓角須為 3–15 mm。';
 return '';
}
export function buildBin(settings,{ids={},origin={x:0,y:0}}={}){
 const p=normalize(settings),problem=error(p);if(problem)return fail(problem);
 const g=binSize(p),T=g.T,work=emptyWork(T),parts={},find=item=>work.comps.find(q=>q.id===parts[item].id),at=[-1,1];
 // Side panel: x runs to the front. Replace the square top of a footed board by the slope.
 const H=p.h+T,seat=-H/2+T,mid=T/2-seat,y=g.L/2,side=tenonBoard({l:g.L,w:p.h,T,feet:at.map(s=>({at:s*g.footY,size:g.foot}))});
 side.shape=[...side.shape.slice(0,-2),{x:y,y:seat+p.lip,r:6},{x:p.d*.42,y:seat+p.lip,r:p.round},{x:-p.d*.22,y:H/2,r:p.round},{x:-y,y:H/2,r:p.round}];
 side.openings=[rect(g.y,seat+p.lip/2,T+p.c,g.lipTab+p.c),rect(-g.y,seat+p.h/2,T+p.c,g.backTab+p.c)];
 const front=tenonBoard({l:p.w,w:p.lip,T,ends:[{at:0,size:g.lipTab}]}),back=tenonBoard({l:p.w,w:p.h,T,ends:[{at:0,size:g.backTab}]});
 const base={l:g.W,w:g.L,shape:rect(0,0,g.W,g.L).map(q=>({...q,r:6})),openings:at.flatMap(s=>at.map(e=>rect(s*g.x,e*g.footY,T+p.c,g.foot+p.c)))};
 for(const [item,form,color] of [['binBase',base,'#8d6e63'],['binL',side,'#d4b483'],['binR',side,'#d4b483'],['binFront',front,'#5d8aa8'],['binBack',back,'#5d8aa8']]){
  const made=addShaped(work,{item,t:T,color,...form},{ids,origin});if(!made.ok)return made;
  parts[item]=made.comp;
 }
 for(const [item,s] of [['binL',-1],['binR',1]]){const r=place(work,find(item),find('binBase'),LEFT,[s*g.x,0,mid]);if(!r.ok)return r;}
 for(const [item,s,h] of [['binFront',1,p.lip],['binBack',-1,p.h]]){const r=placeAt(work,find(item),find('binL'),find('binBase'),UPRIGHT,[0,s*g.y,T/2+h/2]);if(!r.ok)return r;}
 upright(work,find('binBase'));setProduct(find('binBase'),'bin',p);
 return {ok:true,work,rootPart:parts.binBase.id,settings:p};
}
