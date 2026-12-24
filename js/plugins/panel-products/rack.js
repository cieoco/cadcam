/** 05 tool rack: base, back and two stepped supports; position A (low, front) and B (high). */
import {addSheet,addBox,fingerSettings,setProduct,upright,place,cutBox,setCuts,finite,fmt,fail,emptyWork,FLAT,LEFT,RIGHT,UPRIGHT,FAR} from './common.js';
import {joinRack} from './joins.js';

export const DEFAULTS=Object.freeze({l:120,w:80,h:50,t:3,c:.15,frameT:3.2,span:66,hA:30,rise:30,slot:15,lip:25,foot:12,web:8,maxW:126,maxD:86,
 box:1,boxAt:1,tray:1,trayAt:2,trayW:126,trayD:86,toolCount:0,toolW:10,toolDepth:20});
export const POSITIONS=Object.freeze(['A','B']);
/** Frame coordinates: origin at the centre of the base plate, +y to the front. */
export function rackSize(p){
 const T=p.frameT,depth=2*p.maxD+T+p.c+p.web,yA=depth/2,yB=yA-p.maxD,zA=T/2+p.hA,zB=zA+p.rise;
 return {T,depth,yA,yB,zA,zB,back:yB-p.maxD-(T+p.c)/2,top:zB+p.t,height:zB+p.lip+T/2,x:p.span/2,half:(T+p.c)/2,
  front:{A:yA,B:yB},step:{A:zA,B:zB}};
}
export const normalize=(settings={})=>({...DEFAULTS,...settings});
export function error(p){
 const bad=finite(p,Object.keys(DEFAULTS));
 if(bad)return `請輸入有效數值：${bad}。`;
 if(p.frameT<2.5||p.frameT>3.5||p.t<2.5||p.t>3.5)return '板厚須為 2.5–3.5 mm。';
 if(p.c<0||p.c>1)return `配合總間隙須為 0–1 mm。`;
 if(p.maxW<40||p.maxW>500||p.maxD<40||p.maxD>500)return '可放附件的寬與深須為 40–500 mm。';
 if(p.span<p.frameT+10||p.span+p.frameT+p.c+4>p.maxW)return `支撐間距須為 ${fmt(p.frameT+10)}–${fmt(p.maxW-p.frameT-p.c-4)} mm。`;
 if(p.rise<p.t+5)return `階高至少 ${fmt(p.t+5)} mm。`;
 if(p.slot<5||p.lip<5||p.web<5||p.foot<5||2*p.foot+20>2*p.maxD)return '支架的插槽深、擋板高、榫腳長與留料至少 5 mm。';
 if(p.hA<8||p.hA+p.rise<2*p.slot+3)return `兩階高度合計須至少 ${fmt(2*p.slot+3)} mm，背板插槽才不會碰到底板。`;
 if(p.box&&p.tray&&p.boxAt===p.trayAt)return `${POSITIONS[p.boxAt-1]} 位只能裝一件，整理盒與托板不可同位。`;
 if([['box','boxAt'],['tray','trayAt']].some(([on,at])=>p[on]&&![1,2].includes(p[at])))return '位置只能是 A 或 B。';
 return '';
}
/** Tool slots open at the back edge of the tray, evenly spaced. */
function toolCuts(p,id){
 const n=p.toolCount;
 if(!n)return {ok:true,cuts:[]};
 if(!Number.isInteger(n)||n<0||n>12||p.toolW<=0)return fail('工具槽數量須為 0–12 的整數，寬度須大於 0。');
 const web=p.trayW/n-p.toolW;
 if(web<2)return fail(`工具槽 ${n} 個寬 ${fmt(p.toolW)} mm 放不下，每格還差 ${fmt(2-web)} mm。`);
 if(p.toolDepth<=0||p.toolDepth>p.trayD-3)return fail(`工具槽深須在 0 到 ${fmt(p.trayD-3)} mm 之間。`);
 return {ok:true,cuts:Array.from({length:n},(_,i)=>({x:Math.round((-p.trayW/2+p.trayW*(i+.5)/n-p.toolW/2)*1e6)/1e6,y:-p.trayD/2,w:p.toolW,h:p.toolDepth,src:id}))};
}
/** A loose tool tray; its tool slots are part of its own outline. */
export function addTray(work,p,{ids={},origin={x:0,y:0}}={}){
 const made=addSheet(work,{item:'rackTray',l:p.trayW,w:p.trayD,t:p.frameT,ids,origin,color:'#d4b483'});if(!made.ok)return made;
 const tools=toolCuts(p,made.comp.id);if(!tools.ok)return tools;
 const r=setCuts(work,made.comp.id,tools.cuts);
 return r.ok?made:r;
}
function frame(work,p,ids,origin){
 const g=rackSize(p),T=g.T,parts={},z0=-T/2;
 for(const [item,l,w] of [['rackBase',p.maxW,g.depth],['rackBack',p.maxW,2*p.slot+p.lip],['rackL',g.depth,g.top-z0],['rackR',g.depth,g.top-z0]]){
  const r=addSheet(work,{item,l,w,t:T,ids,origin,color:'#7f8c8d'});if(!r.ok)return r;
  parts[item]=r.comp;
 }
 const {rackBase,rackBack,rackL,rackR}=parts,find=c=>work.comps.find(q=>q.id===c.id),zs=(g.top+z0)/2;
 for(const [child,host,R,at] of [[rackL,rackBase,LEFT,[-g.x,0,zs]],[rackR,rackBase,RIGHT,[g.x,0,zs]]]){
  const r=place(work,find(child),find(host),R,at);if(!r.ok)return r;
 }
 // The back crosses both supports; its pose is given in the base frame and re-expressed on the left support.
 const backAt=[0,g.back,g.zB-p.slot+p.lip/2];
 const mounted=place(work,find(rackBack),find(rackBase),UPRIGHT,backAt);if(!mounted.ok)return mounted;
 const cuts={[rackBase.id]:[],[rackBack.id]:[],[rackL.id]:[],[rackR.id]:[]};
 const cut=(comp,box,src)=>cuts[comp.id].push(cutBox(work,find(comp),find(rackBase),box,src.id));
 for(const [side,x] of [[rackL,-g.x],[rackR,g.x]]){
  const xs=[x-g.half,x+g.half];
  cut(side,{y:[-g.yA+p.foot,g.yA-p.foot],z:[-FAR,T/2]},side);
  cut(side,{y:[g.yB,g.yA-T],z:[g.zA,FAR]},side);
  cut(side,{y:[g.yA-T,FAR],z:[g.zA+p.t,FAR]},side);
  cut(side,{y:[-FAR,g.yB-T],z:[g.zB,FAR]},side);
  cut(side,{y:[g.back-g.half,g.back+g.half],z:[g.zB-p.slot,FAR]},rackBack);
  cut(rackBack,{x:xs,z:[-FAR,g.zB-p.slot]},side);
  cut(rackBase,{x:xs,y:[g.yA-p.foot,FAR]},side);
  cut(rackBase,{x:xs,y:[-FAR,-g.yA+p.foot]},side);
 }
 for(const [id,list] of Object.entries(cuts)){const r=setCuts(work,id,list);if(!r.ok)return r;}
 return {ok:true,rootPart:rackBase.id};
}
export function buildRack(settings,{ids={},origin={x:0,y:0}}={}){
 const p=normalize(settings),problem=error(p);if(problem)return fail(problem);
 let work=emptyWork(p.frameT);
 const made=frame(work,p,ids,origin);if(!made.ok)return made;
 upright(work,work.comps.find(c=>c.id===made.rootPart));
 setProduct(work.comps.find(c=>c.id===made.rootPart),'rack',{...p,box:0,tray:0});
 for(const [on,at,make] of [['box','boxAt',()=>addBox(work,fingerSettings(p),'rackBox',{ids,origin})],['tray','trayAt',()=>addTray(work,p,{ids,origin})]])if(p[on]){
  const item=make();if(!item.ok)return item;
  const joined=joinRack(work,{rackRoot:made.rootPart,moduleRoot:item.comp.id,position:POSITIONS[p[at]-1]});
  if(!joined.ok)return joined;
  work=joined.work;
 }
 return {ok:true,work,rootPart:made.rootPart,settings:p};
}
