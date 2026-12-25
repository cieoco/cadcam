/** 由外框剝殼：外寬 W、外深 D、外高 H 固定，板厚與間隙往內扣。正面朝 −y。
 *  無背板時橫板由後緣推入（同抽屜櫃）；有背板時由前緣推入（同工具架）。 */
import {cabinetOutline} from './cabinet-geometry.js';
import {rackOutline} from './rack-geometry.js';
export const SHELL_LAYERS=6;
const limits={widthMm:[40,420],depthMm:[40,420],heightMm:[20,420],thicknessMm:[2.5,3.5],clearanceMm:[0,.5],overlapMm:[20,200]};
export const isShellRole=(s,r)=>['base','left','right'].includes(r)||r==='top'&&s.top||r==='back'&&s.back||/^shelf[1-5]$/.test(r)&&+r[5]<s.clears.length;
export function normalizeShell(s){
 const o={jointKind:'shell'};
 for(const k in limits){const v=s[k],[a,b]=limits[k];if(!Number.isFinite(v)||v<a||v>b)return null;o[k]=v;}
 if(typeof s.back!=='boolean'||typeof s.top!=='boolean'||!s.back&&!s.top||!Array.isArray(s.clears)||!s.clears.length||s.clears.length>SHELL_LAYERS||s.clears.some(v=>!Number.isFinite(v)||v<15))return null;
 const {thicknessMm:t,clears}=s=Object.assign(o,{back:s.back,top:s.top,clears:[...s.clears]});
 return Math.abs(clears.reduce((a,b)=>a+b,0)+(clears.length+(s.top?1:0))*t-s.heightMm)<1e-4?s:null;
}
/** 橫板中心高度（自側板中心起）：第 i 層的底板，i=0 為底板。 */
export const shellLevel=(s,i)=>s.thicknessMm*(i+.5)-s.heightMm/2+s.clears.slice(0,i).reduce((a,b)=>a+b,0);
export const shellSlots=s=>s.clears.slice(1).map((_,i)=>shellLevel(s,i+1)).reverse();
// 其餘板件沿用抽屜櫃與工具架的外形。
const like=s=>({...s,lengthMm:s.widthMm-2*s.thicknessMm,widthMm:s.depthMm,heightMm:s.heightMm/3-s.thicknessMm});
export function shellSize(s,r){
 const t=s.thicknessMm;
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
 return s.back?rackOutline(like(s),r==='base'||r==='back'?r:'carrier'):cabinetOutline(like(s),'base');
}
