/** 由外框剝殼：外寬 W、外深 D、外高 H 固定，板厚與間隙往內扣。正面朝 −y。
 *  無背板時橫板由後緣推入（同抽屜櫃）；有背板時由前緣推入（同工具架）。 */
import {cabinetOutline} from './cabinet-geometry.js';
import {rackOutline} from './rack-geometry.js';
export const SHELL_LAYERS=6,SHELL_COLS=3,WALL_WEB=8;
const limits={widthMm:[40,420],depthMm:[40,420],heightMm:[20,420],thicknessMm:[2.5,3.5],clearanceMm:[0,.5],overlapMm:[20,200]};
export const isShellRole=(s,r)=>['base','left','right'].includes(r)||r==='top'&&s.top||r==='back'&&s.back||/^shelf[1-5]$/.test(r)&&+r[5]<s.clears.length||/^wall[1-6][12]$/.test(r)&&+r[5]<(s.cols?.[r[4]-1]?.length||1);
export function normalizeShell(s){
 const o={jointKind:'shell'},raw=s;
 for(const k in limits){const v=s[k],[a,b]=limits[k];if(!Number.isFinite(v)||v<a||v>b)return null;o[k]=v;}
 if(typeof s.back!=='boolean'||typeof s.top!=='boolean'||!s.back&&!s.top||!Array.isArray(s.clears)||!s.clears.length||s.clears.length>SHELL_LAYERS||s.clears.some(v=>!Number.isFinite(v)||v<15))return null;
 const {thicknessMm:t,clears}=s=Object.assign(o,{back:s.back,top:s.top,clears:[...s.clears]});
 if(!(Math.abs(clears.reduce((a,b)=>a+b,0)+(clears.length+(s.top?1:0))*t-s.heightMm)<1e-4))return null;
 if(raw.cols===undefined)return s;
 // 左右分格：每層各格淨寬。只有一格的作品不留欄位，與舊檔相同。
 const inner=s.widthMm-2*t,cols=raw.cols;
 if(!Array.isArray(cols)||cols.length!==clears.length||cols.some(l=>!Array.isArray(l)||!l.length||l.length>SHELL_COLS||l.some(v=>!Number.isFinite(v)||v<15)||Math.abs(l.reduce((a,b)=>a+b,0)+(l.length-1)*t-inner)>1e-4))return null;
 if(cols.some(l=>l.length>1))s.cols=cols.map(l=>[...l]);
 return shellWallClash(s)?null:s;
}
/** 第 i 層隔板中心（自櫃中心起，向右為正）。 */
export function shellWalls(s,i){
 const t=s.thicknessMm;let x=t-s.widthMm/2;   // 目前這格的左緣
 return (s.cols?.[i]||[]).slice(0,-1).map(w=>{x+=w+t;return Math.round((x-t/2)*1e6)/1e6;});
}
/** 上下兩層隔板要嘛對齊共用一道槽，要嘛錯開留料；回傳衝突的層與差距。 */
export function shellWallClash(s){
 for(let i=1;i<s.clears.length;i++)for(const a of shellWalls(s,i-1))for(const b of shellWalls(s,i)){
  const gap=Math.abs(a-b);if(gap>1e-4&&gap<s.thicknessMm+s.clearanceMm+WALL_WEB)return {layer:i,gap};
 }
 return null;
}
const plateIndex=(s,r)=>r==='base'?0:r==='top'?s.clears.length:/^shelf/.test(r)?+r[5]:-1;
/** 橫板上的隔板槽：上方與下方兩層的隔板，對齊的共用。 */
export function shellPlateSlots(s,r){
 const k=plateIndex(s,r);if(k<0||!s.cols)return [];
 return [...new Set([...(k?shellWalls(s,k-1):[]),...(k<s.clears.length?shellWalls(s,k):[])])].sort((a,b)=>a-b);
}
/** 槽底位置：各板都到櫃深中線，換算成該板自己的座標。 */
export const shellPlateStop=(s,r)=>s.back&&r!=='base'?(s.thicknessMm+s.clearanceMm)/2:0;
/** 橫板中心高度（自側板中心起）：第 i 層的底板，i=0 為底板。 */
export const shellLevel=(s,i)=>s.thicknessMm*(i+.5)-s.heightMm/2+s.clears.slice(0,i).reduce((a,b)=>a+b,0);
export const shellSlots=s=>s.clears.slice(1).map((_,i)=>shellLevel(s,i+1)).reverse();
// 其餘板件沿用抽屜櫃與工具架的外形。
const like=s=>({...s,lengthMm:s.widthMm-2*s.thicknessMm,widthMm:s.depthMm,heightMm:s.heightMm/3-s.thicknessMm});
export function shellSize(s,r){
 const t=s.thicknessMm;
 if(/^wall/.test(r))return {length:s.back?s.depthMm-t-s.clearanceMm:s.depthMm,width:s.clears[r[4]-1]+t*(+r[4]<s.clears.length||s.top?2:1)};
 return r==='left'||r==='right'?{length:s.depthMm,width:s.heightMm}:{length:s.widthMm,width:r==='back'?s.heightMm-t:s.back&&r!=='base'?s.depthMm-t-s.clearanceMm:s.depthMm};
}
/** 側板以「槽開在 −x 邊」描述：無背板時是右側板，有背板時是左側板。 */
export const shellSlotSide=s=>s.back?'left':'right';
export function shellSide(s,slots=true){
 const x=s.depthMm/2,y=s.heightMm/2,t=s.thicknessMm,c=s.clearanceMm,h=(t+c)/2,n=t+(s.back?c:c/2),p=s.back?
  [[-x,-y],[0,-y],[0,n-y],[x,n-y],[x,0],[x-n,0],[x-n,y],...(s.top?[[0,y],[0,y-n],[-x,y-n]]:[[-x,y]])]:
  [[0,n-y],[0,-y],[x,-y],[x,y],[0,y],[0,y-n],[-x,y-n]];
 if(slots)for(const z of shellSlots(s))p.push([-x,z+h],[0,z+h],[0,z-h],[-x,z-h]);
 if(!s.back)p.push([-x,n-y]);
 return p.map(([x,y])=>({x,y}));
}
export function shellOutline(s,r){
 if(r==='left'||r==='right'){const p=shellSide(s);return r===shellSlotSide(s)?p:p.map(p=>({x:-p.x,y:p.y})).reverse();}
 if(/^wall/.test(r))return wallOutline(s,r);
 const p=shellPlate(s,r),xs=shellPlateSlots(s,r);if(!xs.length)return p;
 const h=(s.thicknessMm+s.clearanceMm)/2,y=shellSize(s,r).width/2,e=shellPlateStop(s,r),front=s.back;
 const cut=(front?xs:[...xs].reverse()).flatMap(x=>(front?[[x-h,-y],[x-h,e],[x+h,e],[x+h,-y]]:[[x+h,y],[x+h,e],[x-h,e],[x-h,y]]).map(([x,y])=>({x,y})));
 const at=front?1:5;return [...p.slice(0,at),...cut,...p.slice(at)];
}
/** 沒有隔板槽的橫板與背板。 */
export const shellPlate=(s,r)=>s.back?rackOutline(like(s),r==='base'||r==='back'?r:'carrier'):cabinetOutline(like(s),'base');
/** 隔板：上耳在槽外半段、下耳在槽內半段，上下層對齊時不互撞。x 向後為正。 */
function wallOutline(s,r){
 const {length,width}=shellSize(s,r),t=s.thicknessMm,c=s.clearanceMm,x=length/2,stop=s.back?(t+c)/2:0,mid=(stop-x)/2,y=-width/2,b=y+t,u=b+s.clears[r[4]-1],top=u<width/2-1e-6;
 const p=[[-x,b],[mid+c/2,b],[mid+c/2,y],[stop-c,y],[stop-c,b],[x,b],[x,u],...(top?[[mid-c/2,u],[mid-c/2,u+t],[-x,u+t]]:[[-x,u]])].map(([x,y])=>({x,y}));
 return s.back?p:p.map(p=>({x:-p.x,y:p.y})).reverse();
}
