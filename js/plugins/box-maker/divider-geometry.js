/** Coordinates measured from the inside left/front, independent of the panel stock. */
export const defaultDivider=s=>({x:s.lengthMm/2,y:s.widthMm/2,thicknessMm:s.thicknessMm || 3,clearanceMm:.15,endGapMm:.25,topGapMm:5});
export function dividerCells({lengthMm:L,widthMm:W,divider:{x,y,thicknessMm:t}}){
 return {left:x-t/2,right:L-x-t/2,front:y-t/2,back:W-y-t/2};
}
export function dividerError(s){
 const d=s.divider;if(!d)return '';
 const {x,y,thicknessMm:t,clearanceMm:c,endGapMm:e,topGapMm:g}=d;
 if(![x,y,t,c,e,g].every(Number.isFinite))return '請填入隔板尺寸與位置。';
 if(t<2.5||t>3.5)return '隔板厚度須為 2.5–3.5 mm。';
 if(c<0||c>1||c>t/4)return '隔板槽總間隙須介於零與板厚的四分之一之間。';
 if(e<0||g<0||s.heightMm-g<=2*t)return '請核對端隙及頂部留空，隔板高度須大於兩倍板厚。';
 if(Math.min(...Object.values(dividerCells(s)))<=e+c/2)return '插槽超出隔板邊緣，請移向盒內或縮小端隙。';
 return '';
}
export function normalizeDivider(s){
 if(!s.divider||dividerError(s))return null;
 const {x,y,thicknessMm,clearanceMm,endGapMm,topGapMm}=s.divider;
 return {x,y,thicknessMm,clearanceMm,endGapMm,topGapMm};
}
export function dividerSize(s,role){
 return {length:(role==='dividerLong'?s.lengthMm:s.widthMm)-2*s.divider.endGapMm,width:s.heightMm-s.divider.topGapMm};
}
export function dividerOutline(s,role){
 const {length,width}=dividerSize(s,role),d=s.divider,long=role==='dividerLong';
 const x=length/2,y=width/2,a=(long?d.x:d.y)-d.endGapMm-x,r=(d.thicknessMm+d.clearanceMm)/2;
 return halfLap(length,width,a+x,2*r,long);
}
export function halfLap(length,width,at,slot,long){
 const x=length/2,y=width/2,a=at-x,r=slot/2;
 const ring=[[-x,-y],[x,-y],[x,y],[a+r,y],[a+r,0],[a-r,0],[a-r,y],[-x,y]];
 if(!long)ring.reverse();
 return ring.map(([x,y])=>({x,y:long?y:-y}));
}
