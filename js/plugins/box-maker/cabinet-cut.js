/** 櫃體刀路：缺角沿用指榫避空；側板中央窄槽讓刀心走到半深線，內角落在槽底外。 */
import {fingerCut} from './finger-cut.js';
import {cabinetOutline,cabinetSize} from './cabinet-geometry.js';
const fmt=n=>Number(n.toFixed(4));
export function cabinetCut(panel,outline,diameter){
 const {settings:s,role}=panel;
 if(role!=='left'&&role!=='right')return fingerCut(outline,diameter);
 const w=s.thicknessMm+s.clearanceMm,h=w/2,r=diameter/2,x=cabinetSize(s,role).length/2;
 if(!(diameter>0))return {ok:false,error:'刀徑必須為正數'};
 if(diameter>w+1e-7)return {ok:false,error:'插槽寬 '+fmt(w)+' mm，差 '+fmt(diameter-w)+' mm。請選較小刀具或雷射切割。'};
 // 先算沒有中槽的外形，再把中槽接回後緣。
 const body=fingerCut(cabinetOutline(s,'right').filter(p=>Math.abs(Math.abs(p.y)-h)>1e-7),diameter);
 if(!body.ok)return body;
 const splice=(ring,edge,slot)=>{
  const i=ring.findIndex((p,k)=>{const q=ring[(k+1)%ring.length];return Math.abs(p.x-edge)<1e-7&&Math.abs(q.x-edge)<1e-7&&p.y>h&&q.y<-h;});
  if(i<0)throw Error('櫃側板後緣遺失');
  return [...ring.slice(0,i+1),...slot,...ring.slice(i+1)];
 };
 const arc=(cy,from)=>Array.from({length:19},(_,i)=>{const a=(from-i*5)*Math.PI/180;return {x:r*Math.cos(a),y:cy+r*Math.sin(a)};});
 const path=splice(body.path,-x-r,[{x:-x-r,y:h-r},{x:0,y:h-r},{x:0,y:r-h},{x:-x-r,y:r-h}]);
 const ref=splice(body.outline,-x,[{x:-x,y:h},...arc(h-r,90),...arc(r-h,0),{x:-x,y:-h}]);
 const xs=outline.map(p=>p.x),ys=outline.map(p=>p.y),dx=(Math.min(...xs)+Math.max(...xs))/2,dy=(Math.min(...ys)+Math.max(...ys))/2;
 const map=ring=>{const out=ring.map(p=>({x:dx+(role==='right'?p.x:-p.x),y:dy+p.y})).filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>1e-7);return role==='right'?out:out.reverse();};
 return {ok:true,path:map(path),outline:map(ref),minWeb:Math.min(body.minWeb,x-r)};
}
