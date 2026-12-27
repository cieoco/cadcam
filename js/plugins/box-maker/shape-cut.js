/** Cutter-centre path for free outlines and closed openings (docs/SDD-PANEL-TENON.md).
 * Rings run with the solid on the left: outline CCW, opening CW. A square inner corner gets a
 * relief that just reaches the corner; the end of a narrow slot is cut one radius deeper. */
import {inside,toRing,MIN_WEB} from './panel-shape.js';

const EPS=1e-6,ARC=Math.PI/36,SHARP=Math.PI/9,LEFT_WEB=1;
const fmt=n=>Number(n.toFixed(3));
const add=(p,v,k=1)=>({x:p.x+v.x*k,y:p.y+v.y*k}),gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const area=r=>r.reduce((s,a,i)=>{const b=r[(i+1)%r.length];return s+a.x*b.y-b.x*a.y;},0);
/** Clockwise arc around c from a to b (the cutter stands outside the solid). */
function arc(c,a,b,r){
 const s=Math.atan2(a.y-c.y,a.x-c.x),sweep=(s-Math.atan2(b.y-c.y,b.x-c.x)+4*Math.PI)%(2*Math.PI),n=Math.ceil(sweep/ARC),out=[a];
 for(let k=1;k<n;k++)out.push({x:c.x+r*Math.cos(s-sweep*k/n),y:c.y+r*Math.sin(s-sweep*k/n)});
 return [...out,b];
}
function crosses(ring){
 const f=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x),n=ring.length;
 for(let i=0;i<n;i++)for(let j=i+2;j<n;j++){
  if(i===0&&j===n-1)continue;
  const [a,b,c,d]=[ring[i],ring[i+1],ring[j],ring[(j+1)%n]];
  if(f(a,b,c)*f(a,b,d)<-1e-12&&f(c,d,a)*f(c,d,b)<-1e-12)return true;
 }
 return false;
}
function ringCut(ring,d){
 const n=ring.length,r=d/2,fail=error=>({ok:false,error});
 const U=ring.map((a,i)=>{const b=ring[(i+1)%n],l=gap(a,b);return {x:(b.x-a.x)/l,y:(b.y-a.y)/l};}),N=U.map(u=>({x:u.y,y:-u.x}));
 const turn=ring.map((_,i)=>{const u=U[(i+n-1)%n],v=U[i];return Math.atan2(u.x*v.y-u.y*v.x,u.x*v.x+u.y*v.y);});
 const sharp=i=>turn[i]<-SHARP,len=i=>gap(ring[i],ring[(i+1)%n]);
 const ends=new Map();
 for(let i=0;i<n;i++){
  const j=(i+1)%n;
  if(!sharp(i)||!sharp(j)||len(i)>d*Math.SQRT2+EPS)continue;
  if(len(i)<d-EPS)return fail(`槽寬 ${fmt(len(i))} mm 小於刀徑 ${d} mm，差 ${fmt(d-len(i))} mm。可選較小刀具或雷射切割。`);
  if([i,j].some(k=>Math.abs(turn[k]+Math.PI/2)>.01))return fail('窄槽底須為直角。');
  ends.set(i,{a:add(ring[i],U[i],r),b:add(ring[j],U[i],-r)});
 }
 const path=[],outline=[],reliefs=[],first=[],last=[];
 // Edge length used up by a relief at vertex i.
 const used=i=>sharp(i)&&!ends.has(i)&&!ends.has((i+n-1)%n)?2*r*Math.sin(-turn[i]/2):0;
 for(let i=0;i<n;i++){
  const p=ring[i],h=(i+n-1)%n,m={x:N[h].x+N[i].x,y:N[h].y+N[i].y};
  first[i]=path.length;
  if(ends.has(i)){
   const {a,b}=ends.get(i),back=add({x:0,y:0},N[i],-r);
   path.push(a);outline.push(...arc(a,p,add(a,back),r));
   if(gap(a,b)>EPS){path.push(b);outline.push(add(b,back));}
   reliefs.push({at:[h,i,(i+1)%n],points:[a,b]});
  }else if(ends.has(h)){
   const {b}=ends.get(h);
   outline.push(...arc(b,add(b,N[h],-r),p,r).slice(1));
  }else if(turn[i]>EPS){
   const a0=Math.atan2(N[h].y,N[h].x),steps=Math.max(1,Math.ceil(turn[i]/ARC));
   for(let k=0;k<=steps;k++)path.push({x:p.x+r*Math.cos(a0+turn[i]*k/steps),y:p.y+r*Math.sin(a0+turn[i]*k/steps)});
   outline.push(p);
  }else{
   const den=1+N[h].x*N[i].x+N[h].y*N[i].y;
   if(den<.05)return fail('內角過尖，刀具進不去。');
   const at=add(p,m,r/den);
   path.push(at);
   if(sharp(i)){
    const l=Math.hypot(m.x,m.y),b={x:m.x/l,y:m.y/l},c=add(p,b,r),k=used(i);
    if(k+used((i+1)%n)>=len(i)-EPS||k+used(h)>=len(h)-EPS)return fail(`內角旁的邊太短，避空會切穿（刀徑 ${d} mm）。`);
    path.push(c,at);outline.push(...arc(c,add(p,U[h],-k),add(p,U[i],k),r));
    reliefs.push({at:[h,i],points:[c]});
   }else outline.push(p);
  }
  last[i]=Math.max(first[i],path.length-1);
 }
 // Facets shorter than the cutter allows turn the offset edge around: the inner radius is too small.
 for(let i=0;i<n;i++){
  const j=(i+1)%n;
  if(ends.has(i)||ends.has((i+n-1)%n)||ends.has(j))continue;
  const a=path[last[i]],b=path[first[j]];
  if((b.x-a.x)*U[i].x+(b.y-a.y)*U[i].y<-EPS)return fail(`有內側圓角或缺口小於刀具半徑 ${fmt(r)} mm。`);
 }
 const clean=list=>{const out=list.filter((p,i)=>gap(p,list[(i+list.length-1)%list.length])>1e-7);return out;};
 const centre=clean(path),cut=clean(outline),deep=reliefs.flatMap(q=>q.points);
 for(const p of centre)if(!deep.includes(p)&&toRing(p,ring)<r-1e-4)return fail(`刀徑 ${d} mm 掃掠會切入板件。`);
 let web=Infinity;
 for(const q of reliefs)for(const p of q.points)ring.forEach((a,i)=>{if(!q.at.includes(i))web=Math.min(web,toRing(p,[a,ring[(i+1)%n]])-r);});
 if(web<-EPS)return fail(`避空會切入板件（刀徑 ${d} mm）。`);
 if(crosses(cut))return fail(`避空輪廓交叉（刀徑 ${d} mm）。`);
 return {ok:true,path:centre,outline:cut};
}
/** {ok,outline,path,openings:[{outline,path}],minWeb}; `openings` are point rings in either direction. */
export function shapeCut(outline,openings,diameter){
 if(!Number.isFinite(diameter)||diameter<=EPS)return {ok:false,error:'刀徑必須為正數'};
 const run=(ring,ccw)=>ringCut((area(ring)>0)===ccw?ring:[...ring].reverse(),diameter);
 const outer=run(outline,true),inner=openings.map(o=>run(o,false)),bad=[outer,...inner].find(c=>!c.ok);
 if(bad)return bad;
 let minWeb=Infinity;
 const rings=[outer,...inner].map(c=>c.outline);
 for(const [i,a] of rings.entries())for(const b of rings.slice(i+1))minWeb=Math.min(minWeb,...a.map(p=>toRing(p,b)),...b.map(p=>toRing(p,a)));
 if(inner.some(c=>!c.outline.every(p=>inside(p,outer.outline)))||minWeb<Math.min(LEFT_WEB,MIN_WEB)-EPS)return {ok:false,error:`開口避空後與板邊或相鄰開口只剩 ${fmt(minWeb)} mm，須至少 ${LEFT_WEB} mm（刀徑 ${diameter} mm）。`};
 return {ok:true,outline:outer.outline,path:outer.path,openings:inner.map(({outline,path})=>({outline,path})),minWeb};
}
