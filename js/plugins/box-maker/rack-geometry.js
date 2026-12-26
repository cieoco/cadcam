/** 工具架：四片支架，A／B 兩組前開半深槽共用同一種帶耳托板。正面朝 −y。 */
export const RACK_ROLES=['base','left','right','back','carrier','tray'];
const limits={lengthMm:[62,410],widthMm:[60,420],heightMm:[28,130],thicknessMm:[2.5,3.5],clearanceMm:[0,.5],toolMm:[3,40],toolCount:[0,20]};
export function normalizeRack(s){
 const o={};
 for(const k in limits){const v=s[k],[a,b]=limits[k];if(!Number.isFinite(v)||v<a||v>b)return null;o[k]=v;}
 if(!Number.isInteger(o.toolCount)||o.toolCount&&rackHoleWeb(o)<4)return null;
 return {...o,jointKind:'rack'};
}
export const rackHeight=s=>3*(s.heightMm+s.thicknessMm);
const plateDepth=s=>s.widthMm-s.thicknessMm-s.clearanceMm;
/** 工具孔排一列、等距；回傳孔與孔、孔與板邊之間最小留料。 */
export const rackHoleWeb=s=>Math.min(s.lengthMm/(s.toolCount+1),plateDepth(s)/2)-s.toolMm/(s.toolCount>1?1:2);
export function rackSize(s,r){
 const t=s.thicknessMm,w=s.lengthMm+2*t;
 return r==='left'||r==='right'?{length:s.widthMm,width:rackHeight(s)}:{length:w,width:r==='base'?s.widthMm:r==='back'?rackHeight(s)-t:plateDepth(s)};
}
/** 槽中心高度（自側板中心起）：A 在下、B 在上。 */
export const rackLevels=s=>[-1,1].map(k=>k*(s.heightMm+s.thicknessMm)/2);
export function rackOutline(s,r,slots=true){
 const {length,width}=rackSize(s,r),t=s.thicknessMm,c=s.clearanceMm/2,x=length/2,y=width/2,i=x-t-c,q=p=>p.map(([x,y])=>({x,y}));
 if(r==='base')return q([[-i,-y],[i,-y],[i,c],[x,c],[x,y],[-x,y],[-x,c],[-i,c]]);
 if(r==='back'){const e=c-t/2;return q([[-i,-y],[i,-y],[i,e],[x,e],[x,y],[-x,y],[-x,e],[-i,e]]);}
 if(r!=='left'&&r!=='right'){const e=(s.widthMm-width)/2-c;return q([[-x,-y],[x,-y],[x,e],[i,e],[i,y],[-i,y],[-i,e],[-x,e]]);}
 const h=t/2+c,p=[[-x,-y],[0,-y],[0,t+2*c-y],[x,t+2*c-y],[x,0],[x-t-2*c,0],[x-t-2*c,y],[-x,y]];
 if(slots)for(const z of rackLevels(s).reverse())p.push([-x,z+h],[0,z+h],[0,z-h],[-x,z-h]);
 const out=q(p);
 return r==='left'?out:out.map(p=>({x:-p.x,y:p.y})).reverse();
}
export const rackHoles=(s,r)=>r!=='tray'?[]:Array.from({length:s.toolCount},(_,i)=>({id:'rack-tool-'+i,x:s.lengthMm*((i+1)/(s.toolCount+1)-.5),y:0,r:s.toolMm/2}));
