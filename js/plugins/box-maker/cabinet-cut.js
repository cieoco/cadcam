/** 櫃體與工具架刀路：缺角沿用指榫避空；窄槽讓刀心走到半深線，內角落在槽底外。 */
import {fingerCut} from './finger-cut.js';
import {cabinetOutline,cabinetSize} from './cabinet-geometry.js';
import {shellSide,shellSlots,shellSlotSide,shellPlate,shellPlateSlots,shellPlateStop,shellSize} from './shell-geometry.js';
import {rackOutline,rackSize,rackLevels} from './rack-geometry.js';
const fmt=n=>Number(n.toFixed(4));
/** body 是沒有窄槽的外形；slots 是開在 −x 邊、深到 x=stop 的槽中心高度（由大到小）。
 *  restore 把這個方向的座標轉回板件座標；flip 表示轉換會反轉繞向。 */
function slotted(body,x,slots,w,outline,diameter,{stop=0,restore=p=>p,flip=false}={}){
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
 const arc=(cy,from)=>Array.from({length:19},(_,i)=>{const a=(from-i*5)*Math.PI/180;return {x:stop+r*Math.cos(a),y:cy+r*Math.sin(a)};});
 const path=splice(cut.path,-x-r,z=>[{x:-x-r,y:z+h-r},{x:stop,y:z+h-r},{x:stop,y:z+r-h},{x:-x-r,y:z+r-h}]);
 const ref=splice(cut.outline,-x,z=>[{x:-x,y:z+h},...arc(z+h-r,90),...arc(z+r-h,0),{x:-x,y:z-h}]);
 const xs=outline.map(p=>p.x),ys=outline.map(p=>p.y),dx=(Math.min(...xs)+Math.max(...xs))/2,dy=(Math.min(...ys)+Math.max(...ys))/2;
 const map=ring=>{const out=ring.map(restore).map(p=>({x:dx+p.x,y:dy+p.y})).filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>1e-7);return flip?out.reverse():out;};
 return {ok:true,path:map(path),outline:map(ref),minWeb:Math.min(cut.minWeb,x-stop-r)};
}
const mirrored=on=>on?{restore:p=>({x:-p.x,y:p.y}),flip:true}:{};
export function cabinetCut({settings:s,role},outline,diameter){
 if(role!=='left'&&role!=='right')return fingerCut(outline,diameter);
 const w=s.thicknessMm+s.clearanceMm,body=cabinetOutline(s,'right').filter(p=>Math.abs(Math.abs(p.y)-w/2)>1e-7);
 return slotted(body,cabinetSize(s,role).length/2,[0],w,outline,diameter,mirrored(role==='left'));
}
export function rackCut({settings:s,role},outline,diameter){
 if(role==='tray'&&s.toolCount&&diameter>s.toolMm+1e-7)return {ok:false,error:'工具孔直徑 '+fmt(s.toolMm)+' mm，小於刀徑。請選較小刀具或加大工具孔。'};
 if(role!=='left'&&role!=='right')return fingerCut(outline,diameter);
 return slotted(rackOutline(s,'left',false),rackSize(s,role).length/2,rackLevels(s).reverse(),s.thicknessMm+s.clearanceMm,outline,diameter,mirrored(role==='right'));
}
export function shellCut({settings:s,role},outline,diameter){
 const slots=shellSlots(s),walls=shellPlateSlots(s,role);
 if(walls.length){
  // 橫板的隔板槽開在前緣（有背板）或後緣；轉 90° 後與側板用同一套刀路。
  const f=s.back,turn=p=>f?{x:p.y,y:-p.x}:{x:-p.y,y:p.x},restore=p=>f?{x:-p.y,y:p.x}:{x:p.y,y:-p.x},stop=shellPlateStop(s,role);
  return slotted(shellPlate(s,role).map(turn),shellSize(s,role).width/2,walls.map(x=>f?-x:x).sort((a,b)=>b-a),s.thicknessMm+s.clearanceMm,outline,diameter,{stop:f?stop:-stop,restore});
 }
 if(role!=='left'&&role!=='right'||!slots.length)return fingerCut(outline,diameter);
 return slotted(shellSide(s,false),s.depthMm/2,slots,s.thicknessMm+s.clearanceMm,outline,diameter,mirrored(role!==shellSlotSide(s)));
}
