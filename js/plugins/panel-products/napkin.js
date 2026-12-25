/** Napkin holder: two side panels and two end bars locked by through tenons (SDD-PANEL-TENON).
 * Frame coordinates: origin at the centre of the base plate, x along the napkins, z up. */
import {addSheet,setShape,setProduct,upright,place,placeAt,finite,fmt,fail,emptyWork,LEFT,UPRIGHT} from './common.js';

export const DEFAULTS=Object.freeze({l:130,g:40,h:80,t:3.2,c:.15,bar:24,lift:20,scoop:16,round:14});
export const normalize=(settings={})=>({...DEFAULTS,...settings});
/** Side material beyond an end bar, base material beyond a side panel, bar shoulder. */
const END=12,RIM=10,SHOULDER=6,FOOT=24;
export function napkinSize(p){
 const T=p.t,L=p.l+2*T+2*END;
 return {T,L,D:p.g+2*T+2*RIM,H:p.h+T,x:(p.l+T)/2,y:(p.g+T)/2,foot:Math.min(FOOT,p.l/5),footX:p.l/4,tenon:p.bar-2*SHOULDER,z:T/2+p.lift+p.bar/2};
}
export function error(p){
 const bad=finite(p,Object.keys(DEFAULTS));
 if(bad)return `請輸入有效數值：${bad}。`;
 if(p.t<2.5||p.t>3.5)return '板厚須為 2.5–3.5 mm。';
 if(p.c<0||p.c>1)return '配合總間隙須為 0–1 mm。';
 if(p.l<80||p.l>300)return '內長須為 80–300 mm。';
 if(p.g<15||p.g>120)return '放置厚度須為 15–120 mm。';
 if(p.h<50||p.h>200)return '側板高須為 50–200 mm。';
 if(p.bar<20)return '橫檔高至少 20 mm，榫頭才有兩側肩部。';
 if(p.lift<4)return '橫檔離底至少 4 mm。';
 if(p.round<3||p.round>30)return '圓角須為 3–30 mm。';
 const room=p.h-p.round-p.lift-p.bar;
 if(room<0)return `橫檔太高，超出 ${fmt(-room)} mm。請降低橫檔、減少圓角或加高側板。`;
 if(p.scoop!==0&&(p.scoop<10||p.scoop>p.h-30))return `取用缺口深須為 0（不開）或 10–${fmt(p.h-30)} mm。`;
 return '';
}
const rect=(x,y,w,h)=>[{x:x-w/2,y:y-h/2},{x:x+w/2,y:y-h/2},{x:x+w/2,y:y+h/2},{x:x-w/2,y:y+h/2}];
/** Side panel: two tenons below, rounded top corners and a shallow scoop to grip the napkins. */
function sideShape(p,g){
 const x=g.L/2,top=g.H/2,low=-g.H/2,seat=low+g.T,f=g.foot/2,a=g.footX,s=p.scoop,w=p.l*.3,r=8;
 return [{x:-x,y:seat},{x:-a-f,y:seat},{x:-a-f,y:low},{x:-a+f,y:low},{x:-a+f,y:seat},{x:a-f,y:seat},{x:a-f,y:low},{x:a+f,y:low},{x:a+f,y:seat},{x,y:seat},{x,y:top,r:p.round},
  ...(s?[{x:w,y:top,r},{x:w-s,y:top-s,r},{x:s-w,y:top-s,r},{x:-w,y:top,r}]:[]),{x:-x,y:top,r:p.round}];
}
/** End bar: one full-depth tenon at each end, shoulders against the side panels. */
function barShape(p,g){
 const x=p.g/2+g.T,b=p.g/2,y=p.bar/2,e=g.tenon/2;
 return [{x:-b,y:-y},{x:b,y:-y},{x:b,y:-e},{x,y:-e},{x,y:e},{x:b,y:e},{x:b,y},{x:-b,y},{x:-b,y:e},{x:-x,y:e},{x:-x,y:-e},{x:-b,y:-e}];
}
export function buildNapkin(settings,{ids={},origin={x:0,y:0}}={}){
 const p=normalize(settings),problem=error(p);if(problem)return fail(problem);
 const g=napkinSize(p),T=g.T,work=emptyWork(T),parts={},find=c=>work.comps.find(q=>q.id===c.id);
 const mid=(g.H-T)/2,slots=g.z-mid;
 const side={shape:sideShape(p,g),openings:[-g.x,g.x].map(x=>rect(x,slots,T+p.c,g.tenon+p.c))};
 for(const [item,l,w,form,color] of [
  ['napBase',g.L,g.D,{shape:rect(0,0,g.L,g.D).map(q=>({...q,r:8})),openings:[-g.y,g.y].flatMap(y=>[-g.footX,g.footX].map(x=>rect(x,y,g.foot+p.c,T+p.c)))},'#8d6e63'],
  ['napFront',g.L,g.H,side,'#d4b483'],['napBack',g.L,g.H,side,'#d4b483'],
  ['napL',p.g+2*T,p.bar,{shape:barShape(p,g)},'#5d8aa8'],['napR',p.g+2*T,p.bar,{shape:barShape(p,g)},'#5d8aa8']]){
  const made=addSheet(work,{item,l,w,t:T,ids,origin,color});if(!made.ok)return made;
  parts[item]=made.comp;
  const shaped=setShape(work,made.comp.id,form);if(!shaped.ok)return shaped;
 }
 const {napBase,napFront,napBack,napL,napR}=parts;
 for(const [child,y] of [[napFront,g.y],[napBack,-g.y]]){const r=place(work,find(child),find(napBase),UPRIGHT,[0,y,mid]);if(!r.ok)return r;}
 for(const [child,x] of [[napL,-g.x],[napR,g.x]]){const r=placeAt(work,find(child),find(napFront),find(napBase),LEFT,[x,0,g.z]);if(!r.ok)return r;}
 upright(work,find(napBase));
 setProduct(find(napBase),'napkin',p);
 return {ok:true,work,rootPart:napBase.id,settings:p};
}
