/** 兩層櫃：橫板耳部由後方推入側板半深槽。正面朝 −y（組立預設鏡頭）。 */
export const CABINET_ROLES=['base','left','right','shelf','top'];
const limits={lengthMm:[62,410],widthMm:[62,420],heightMm:[28,130],thicknessMm:[2.5,3.5],clearanceMm:[0,.5],overlapMm:[20,200]};
export function normalizeCabinet(s){
 const o={};
 for(const k in limits){const v=s[k],[a,b]=limits[k];if(!Number.isFinite(v)||v<a||v>b)return null;o[k]=v;}
 return {...o,jointKind:'cabinet'};
}
const side=r=>r==='left'||r==='right';
export const cabinetSize=(s,r)=>side(r)?{length:s.widthMm,width:2*s.heightMm+3*s.thicknessMm}:{length:s.lengthMm+2*s.thicknessMm,width:s.widthMm};
export function cabinetOutline(s,r){
 const {length,width}=cabinetSize(s,r),t=s.thicknessMm,c=s.clearanceMm/2,x=length/2,y=width/2,q=(...p)=>p.map(([x,y])=>({x,y}));
 if(!side(r)){const i=x-t-c;return q([-i,-y],[i,-y],[i,c],[x,c],[x,y],[-x,y],[-x,c],[-i,c]);}
 const h=t/2+c,p=q([0,t+c-y],[0,-y],[x,-y],[x,y],[0,y],[0,y-t-c],[-x,y-t-c],[-x,h],[0,h],[0,-h],[-x,-h],[-x,t+c-y]);
 return r==='right'?p:p.map(p=>({x:-p.x,y:p.y})).reverse();
}
