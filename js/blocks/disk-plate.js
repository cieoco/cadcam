import {DEFAULT_HOLE_MM} from './member-stock.js';
/** 圓盤沿用兩孔剛體；外徑獨立於孔距，板厚由作品加工設定提供。 */
export const isDisk = comp => comp?.type === 'bar' && comp.shape === 'disk';
export const diskDiameter = comp => Number(comp.diameterMm) || 100;
// 軸向總長含兩端。3 mm 單片相容舊作品，短件避免兩片重疊。
export function rollerSections(comp) {
  if(!isDisk(comp)||comp.wheelWidthMm!=null)return null;
  // 舊文字滾輪只有相對軸心 ±16 mm 的兩個工作孔。
  const legacy=comp.holes?.length===1&&comp.holes[0].u===-16&&comp.holes[0].v===0&&
    Math.abs(Math.hypot(comp.p2?.x-comp.p1?.x,comp.p2?.y-comp.p1?.y)-16)<8e-5;
  const length=comp.rollerLengthMm??(legacy?3:0);
  if(!(length>0))return null;
  if(length<=3)return {end:length,middle:0,far:0};
  const end=Math.min(3,length/2);
  return {end,middle:length-2*end,far:length-end};
}
export function diskOutline(comp, center = {x:0,y:0}) {
  const r=diskDiameter(comp)/2;
  return Array.from({length:128},(_,i)=>({x:center.x+r*Math.cos(i*Math.PI/64),y:center.y+r*Math.sin(i*Math.PI/64)}));
}
export function validateDisk(comp, radius, diameter=diskDiameter(comp), holeDiameter=DEFAULT_HOLE_MM) {
  if(!Number.isFinite(diameter)||diameter<20||diameter>2000)return '外徑請填 20–2000 mm。';
  if(comp.wheelWidthMm!==undefined)return ''; // TT wheel has only its central shaft bore.
  if(!Number.isFinite(radius)||radius<8)return '工作孔距中心至少 8 mm。';
  if(radius+holeDiameter/2+1>diameter/2)return '工作孔太靠近圓盤邊緣，請加大外徑或縮小孔距。';
  return '';
}
