/** Two-handed tote (SDD-PANEL-TENON 7). The base and both long sides pass through the end panels,
 * so the load hangs on tenons; the ends also form the feet.
 * Frame coordinates: origin at the centre of the base plate, x along the tote, z up. */
import {setProduct,upright,place,placeAt,finite,fmt,fail,emptyWork,LEFT,UPRIGHT} from './common.js';
import {rect,tenonBoard,addShaped} from './tenon.js';

export const DEFAULTS=Object.freeze({l:220,w:120,h:70,ear:50,t:3.2,c:.15,foot:12,round:14});
export const normalize=(settings={})=>({...DEFAULTS,...settings});
const RIM=8,HAND=90,GRIP=26,TOP=14,CHEEK=16;
export function toteSize(p){
 const T=p.t,D=p.w+2*T+2*RIM;
 return {T,D,x:(p.l+T)/2,y:(p.w+T)/2,low:-T/2-p.foot,top:T/2+p.h+p.ear,H:p.foot+T+p.h+p.ear,tab:Math.min(40,p.w/4),tabY:p.w/4,sideTab:Math.max(12,p.h*.45),foot:Math.min(30,p.l/6),footX:p.l/4};
}
export function error(p){
 const bad=finite(p,Object.keys(DEFAULTS));
 if(bad)return `請輸入有效數值：${bad}。`;
 if(p.t<2.5||p.t>3.5)return '板厚須為 2.5–3.5 mm。';
 if(p.c<0||p.c>1)return '配合總間隙須為 0–1 mm。';
 if(p.l<100||p.l>380)return '內長須為 100–380 mm。';
 const least=HAND+2*CHEEK-2*p.t-2*RIM;
 if(p.w<least||p.w>250)return `內寬須為 ${fmt(Math.ceil(least))}–250 mm，端板才放得下手孔。`;
 if(p.h<35||p.h>150)return '側板高須為 35–150 mm。';
 if(p.ear<TOP+GRIP+4||p.ear>100)return `提耳高須為 ${TOP+GRIP+4}–100 mm。`;
 if(p.foot<6||p.foot>40)return '腳高須為 6–40 mm。';
 if(p.round<6||p.round>25)return '圓角須為 6–25 mm。';
 return '';
}
/** End panel: raised ear with a rounded hand hole; slopes in when the tote is wider than the ear. */
function endShape(p,g){
 const y=g.D/2,b=-g.H/2,top=g.H/2,ear=HAND/2+CHEEK,sill=top-p.ear+4,r=p.round,slope=y-ear;
 // The flat and the slope must both hold their corner radii.
 return [{x:-y,y:b,r:4},{x:y,y:b,r:4},...(slope>r?[{x:y,y:sill,r:6},{x:ear,y:top,r}]:[{x:y,y:top,r}]),...(slope>r?[{x:-ear,y:top,r},{x:-y,y:sill,r:6}]:[{x:-y,y:top,r}])];
}
export function buildTote(settings,{ids={},origin={x:0,y:0}}={}){
 const p=normalize(settings),problem=error(p);if(problem)return fail(problem);
 const g=toteSize(p),T=g.T,work=emptyWork(T),parts={},find=item=>work.comps.find(q=>q.id===parts[item].id);
 const mid=(g.low+g.top)/2,sideZ=T/2+p.h/2,at=[-1,1];
 const base=tenonBoard({l:p.l,w:g.D,T,ends:at.map(s=>({at:s*g.tabY,size:g.tab}))});
 const side=tenonBoard({l:p.l,w:p.h,T,ends:[{at:0,size:g.sideTab}],feet:at.map(s=>({at:s*g.footX,size:g.foot}))});
 const slots=at.flatMap(s=>at.map(e=>rect(e*g.footX,s*g.y,g.foot+p.c,T+p.c)));
 const end={l:g.D,w:g.H,shape:endShape(p,g),openings:[...at.map(s=>rect(s*g.tabY,-mid,g.tab+p.c,T+p.c)),...at.map(s=>rect(s*g.y,sideZ-mid,T+p.c,g.sideTab+p.c)),
  rect(0,g.H/2-TOP-GRIP/2,HAND,GRIP).map(q=>({...q,r:GRIP/2}))]};
 for(const [item,form,color] of [['toteBase',{...base,openings:slots},'#8d6e63'],['toteFront',side,'#d4b483'],['toteBack',side,'#d4b483'],['toteL',end,'#5d8aa8'],['toteR',end,'#5d8aa8']]){
  const made=addShaped(work,{item,t:T,color,...form},{ids,origin});if(!made.ok)return made;
  parts[item]=made.comp;
 }
 for(const [item,s] of [['toteFront',1],['toteBack',-1]]){const r=place(work,find(item),find('toteBase'),UPRIGHT,[0,s*g.y,sideZ-side.mid]);if(!r.ok)return r;}
 for(const [item,s] of [['toteL',-1],['toteR',1]]){const r=placeAt(work,find(item),find('toteBase'),find('toteBase'),LEFT,[s*g.x,0,mid]);if(!r.ok)return r;}
 upright(work,find('toteBase'));setProduct(find('toteBase'),'tote',p);
 return {ok:true,work,rootPart:parts.toteBase.id,settings:p};
}
