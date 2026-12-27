/** Free outline and closed openings of a loose panel (docs/SDD-PANEL-TENON.md). Pure geometry.
 * A ring is [{x,y,r?}], panel-centred and CCW; `r` rounds that corner. Loaded on demand. */
import {ringDistance} from '../../blocks/tab-nut-geometry.js';

/** Solid left between an opening and any other edge. */
export const MIN_WEB=2;
const STEP=Math.PI/30,EPS=1e-6;
const area=r=>r.reduce((s,a,i)=>{const b=r[(i+1)%r.length];return s+a.x*b.y-b.x*a.y;},0)/2;
/** Segments that cross or touch; collinear ones only when they overlap. */
const crossing=(a,b,c,d)=>{
 const f=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x),apart=k=>Math.max(a[k],b[k])<Math.min(c[k],d[k])-EPS||Math.max(c[k],d[k])<Math.min(a[k],b[k])-EPS;
 return !apart('x')&&!apart('y')&&f(a,b,c)*f(a,b,d)<=0&&f(c,d,a)*f(c,d,b)<=0;
};
function simple(r){
 const n=r.length;
 for(let i=0;i<n;i++)for(let j=i+2;j<n;j++)if(!(i===0&&j===n-1)&&crossing(r[i],r[i+1],r[j],r[(j+1)%n]))return false;
 return true;
}
/** Polyline of a ring with its corners rounded, or null when the radii do not fit. */
export function roundRing(ring){
 const n=ring.length,cut=ring.map((p,i)=>{
  const a=ring[(i+n-1)%n],b=ring[(i+1)%n],la=Math.hypot(a.x-p.x,a.y-p.y),lb=Math.hypot(b.x-p.x,b.y-p.y);
  if(la<EPS||lb<EPS)return null;
  const u={x:(p.x-a.x)/la,y:(p.y-a.y)/la},v={x:(b.x-p.x)/lb,y:(b.y-p.y)/lb},turn=Math.atan2(u.x*v.y-u.y*v.x,u.x*v.x+u.y*v.y);
  if(Math.abs(turn)<EPS||Math.abs(turn)>Math.PI-.01)return null;
  return {u,v,turn,lb,trim:(p.r||0)*Math.tan(Math.abs(turn)/2)};
 });
 if(cut.some(c=>!c)||cut.some((c,i)=>c.trim+cut[(i+1)%n].trim>c.lb+EPS))return null;
 const out=[];
 ring.forEach((p,i)=>{
  const {u,v,turn,trim}=cut[i];
  if(!p.r){out.push({x:p.x,y:p.y});return;}
  const side=Math.sign(turn),from={x:p.x-u.x*trim,y:p.y-u.y*trim},c={x:from.x-u.y*side*p.r,y:from.y+u.x*side*p.r};
  const a0=Math.atan2(from.y-c.y,from.x-c.x),steps=Math.max(1,Math.ceil(Math.abs(turn)/STEP));
  for(let k=0;k<=steps;k++)out.push(k===steps?{x:p.x+v.x*trim,y:p.y+v.y*trim}:{x:c.x+p.r*Math.cos(a0+turn*k/steps),y:c.y+p.r*Math.sin(a0+turn*k/steps)});
 });
 const clean=out.filter((p,i)=>{const q=out[(i+out.length-1)%out.length];return Math.hypot(p.x-q.x,p.y-q.y)>EPS;});
 return area(clean)>EPS&&simple(clean)?clean:null;
}
const points=raw=>Array.isArray(raw)&&raw.length>=3&&raw.length<=64&&raw.every(p=>p&&[p.x,p.y,p.r??0].every(Number.isFinite)&&(p.r??0)>=0)?raw.map(({x,y,r})=>({x,y,...(r?{r}:{})})):null;
/** {outline,openings} of a panel as polylines. */
export function shapeRings(p,{length,width}){
 const x=length/2,y=width/2;
 return {outline:roundRing(p.shape||[{x:-x,y:-y},{x,y:-y},{x,y},{x:-x,y}]),openings:(p.openings||[]).map(roundRing)};
}
/** Saved fields -> clean fields; null rejects the whole panel. The outline must fill the panel size,
 * because every mount measures from that bounding box. */
export function normalizeShape({shape,openings},{length,width}){
 const out={};
 if(shape!==undefined&&!(out.shape=points(shape)))return null;
 if(openings!==undefined){
  if(!Array.isArray(openings)||!openings.length||openings.length>32)return null;
  out.openings=openings.map(points);
  if(out.openings.some(o=>!o))return null;
 }
 const g=shapeRings(out,{length,width});
 if(!g.outline||g.openings.some(o=>!o))return null;
 const reach=(key,half)=>Math.abs(Math.min(...g.outline.map(p=>p[key]))+half)<1e-4&&Math.abs(Math.max(...g.outline.map(p=>p[key]))-half)<1e-4;
 if(!reach('x',length/2)||!reach('y',width/2))return null;
 const edge=(a,b)=>Math.min(...a.map(p=>toRing(p,b)),...b.map(p=>toRing(p,a)));
 if(g.openings.some((o,i)=>!o.every(p=>inside(p,g.outline))||edge(o,g.outline)<MIN_WEB-1e-4||g.openings.slice(i+1).some(q=>ringDistance(o,q)<MIN_WEB-1e-4)))return null;
 return out;
}
export const inside=(p,ring)=>ring.reduce((hit,a,i)=>{const b=ring[(i+1)%ring.length];return (a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x?!hit:hit;},false);
export const toRing=(p,ring)=>Math.min(...ring.map((a,i)=>{
 const b=ring[(i+1)%ring.length],dx=b.x-a.x,dy=b.y-a.y,k=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
 return Math.hypot(p.x-a.x-k*dx,p.y-a.y-k*dy);
}));
