/** 櫃體與工具架刀路：缺角沿用指榫避空；窄槽讓刀心走到半深線，內角落在槽底外。 */
import {fingerCut} from './finger-cut.js';
import {cabinetOutline,cabinetSize} from './cabinet-geometry.js';
import {shellSide,shellSlots,shellSlotSide} from './shell-geometry.js';
import {rackOutline,rackSize,rackLevels} from './rack-geometry.js';
const fmt=n=>Number(n.toFixed(4));
/** body 是沒有窄槽的外形；slots 是開在 −x 邊、深到 x=0 的槽中心高度。 */
function slotted(body,x,slots,w,outline,diameter,mirror){
 const h=w/2,r=diameter/2;
 if(!(diameter>0))return {ok:false,error:'刀徑必須為正數'};
 if(diameter>w+1e-7)return {ok:false,error:'插槽寬 '+fmt(w)+' mm，差 '+fmt(diameter-w)+' mm。請選較小刀具或雷射切割。'};
 const cut=fingerCut(body,diameter);
 if(!cut.ok)return cut;
 const splice=(ring,edge,insert)=>{
  const i=ring.findIndex((p,k)=>{const q=ring[(k+1)%ring.length];return Math.abs(p.x-edge)<1e-7&&Math.abs(q.x-edge)<1e-7&&p.y>slots[0]+h&&q.y<slots.at(-1)-h;});
  if(i<0)throw Error('側板槽口邊遺失');
  return [...ring.slice(0,i+1),...slots.flatMap(insert),...ring.slice(i+1)];
 };
 const arc=(cy,from)=>Array.from({length:19},(_,i)=>{const a=(from-i*5)*Math.PI/180;return {x:r*Math.cos(a),y:cy+r*Math.sin(a)};});
 const path=splice(cut.path,-x-r,z=>[{x:-x-r,y:z+h-r},{x:0,y:z+h-r},{x:0,y:z+r-h},{x:-x-r,y:z+r-h}]);
 const ref=splice(cut.outline,-x,z=>[{x:-x,y:z+h},...arc(z+h-r,90),...arc(z+r-h,0),{x:-x,y:z-h}]);
 const xs=outline.map(p=>p.x),ys=outline.map(p=>p.y),dx=(Math.min(...xs)+Math.max(...xs))/2,dy=(Math.min(...ys)+Math.max(...ys))/2;
 const map=ring=>{const out=ring.map(p=>({x:dx+(mirror?-p.x:p.x),y:dy+p.y})).filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>1e-7);return mirror?out.reverse():out;};
 return {ok:true,path:map(path),outline:map(ref),minWeb:Math.min(cut.minWeb,x-r)};
}
export function cabinetCut({settings:s,role},outline,diameter){
 if(role!=='left'&&role!=='right')return fingerCut(outline,diameter);
 const w=s.thicknessMm+s.clearanceMm,body=cabinetOutline(s,'right').filter(p=>Math.abs(Math.abs(p.y)-w/2)>1e-7);
 return slotted(body,cabinetSize(s,role).length/2,[0],w,outline,diameter,role==='left');
}
export function rackCut({settings:s,role},outline,diameter){
 if(role==='tray'&&s.toolCount&&diameter>s.toolMm+1e-7)return {ok:false,error:'工具孔直徑 '+fmt(s.toolMm)+' mm，小於刀徑。請選較小刀具或加大工具孔。'};
 if(role!=='left'&&role!=='right')return fingerCut(outline,diameter);
 return slotted(rackOutline(s,'left',false),rackSize(s,role).length/2,rackLevels(s).reverse(),s.thicknessMm+s.clearanceMm,outline,diameter,role==='right');
}
export function shellCut({settings:s,role},outline,diameter){
 const slots=shellSlots(s);
 if(role!=='left'&&role!=='right'||!slots.length)return fingerCut(outline,diameter);
 return slotted(shellSide(s,false),s.depthMm/2,slots,s.thicknessMm+s.clearanceMm,outline,diameter,role!==shellSlotSide(s));
}
