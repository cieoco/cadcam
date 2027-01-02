/** Bad machining does not invalidate a known pose; fastening remains strict. */
import {hitLabels} from './part-labels.js';
export const machiningOutsideMaterial = row => row?.reason === 'unassigned_machining_feature' && !!row.partId && !!row.pickKey;
// Only a complete rail + carriage pair may be deferred as unchecked hardware.
function sliderHardware(row,rows){
 const id=row.sourceIds?.[0];
 const matches=(r,kind)=>r.kind===kind&&r.sourceIds?.[0]===id&&r.code===(kind==='slider'?'material_kind_not_supported':'material_representation_not_supported');
 return !!id && matches(row,row.kind) && ['slider','rails','carriages'].every(kind=>rows.some(r=>matches(r,kind)));
}
export const nonBlockingMaterialCoverage = (row,positioning=false,rows=[]) => ['slider','rails','carriages'].includes(row?.kind) && sliderHardware(row,rows) || positioning && machiningOutsideMaterial(row) || row?.code === 'material_kind_not_supported' && row.kind === 'syringe' || row?.code === 'material_representation_not_supported' && ['motors','pins','grounds'].includes(row.kind);

export function materialName(id,model,displayName,comps,modules,labelOpts){
 const part=model?.materialParts?.find(p=>p.partId===id);if(!part)return id;
 if(part.displayName)return part.displayName;
 if(part.rollerId&&comps?.some(c=>c.id===part.rollerId&&c.axleSet))return part.geometry.kind==='roller-rubber'?'滾輪橡皮筋':'滾輪端板';
 if(part.geometry.kind==='washer'&&id.endsWith('/spacer'))return '隔柱';
 if(part.geometry.kind==='pin')return `${displayName(part.moduleId)}的插銷`;
 if(part.geometry.kind==='bracket-wing')return `${displayName(part.moduleId)}的角碼`;
 if(part.geometry.kind.startsWith('screw')||part.geometry.kind==='washer')return `${displayName(part.moduleId)}的固定螺絲`;
 return hitLabels([id],comps,modules,labelOpts)[0] || id;
}
/** A planar layer warning cannot override proven separation in the actual 3D pose.
 * Unknown geometry remains a warning. Hardware spans include both end bodies. */
export function spatialPlaneFindings(findings,model){
 const bounds=id=>{const p=model?.materialParts?.find(p=>p.partId===id),m=p?.pose?.matrix,g=p?.geometry;if(!m||m.length!==16||!m.every(Number.isFinite)||m[15]!==1||!g?.outlines?.length||!(g.thicknessMm>0))return null;
  const points=g.outlines.flat().flatMap(p=>[0,g.thicknessMm].map(z=>[m[0]*p.x+m[4]*p.y+m[8]*z+m[12],m[1]*p.x+m[5]*p.y+m[9]*z+m[13],m[2]*p.x+m[6]*p.y+m[10]*z+m[14]]));
  if(!points.length||points.some(p=>!p.every(Number.isFinite)))return null;
  return {points,normal:m.slice(8,11)};};
 return findings.filter(f=>{
  const ids=f.parts;
  if(!['same-layer','hardware'].includes(f.kind)||!ids||ids.length<2)return true;
  const boxes=ids.map(bounds);
  if(boxes.some(b=>!b))return true;
  // A rotating base tilts the plate normals away from the world axes.
  // Only discard a warning when a projection proves separation.
  const last=boxes.at(-1).points,span=boxes.slice(0,-1).flatMap(b=>b.points);
  const axes=[[1,0,0],[0,1,0],[0,0,1],...boxes.map(b=>b.normal)];
  return !axes.some(([x,y,z])=>{
    const len=Math.hypot(x,y,z);
    if(!len)return false;
    const project=([a,b,c])=>(a*x+b*y+c*z)/len;
    const u=span.map(project),v=last.map(project);
    return Math.min(Math.max(...u),Math.max(...v))-Math.max(Math.min(...u),Math.min(...v))<=1e-7;
  });
 });
}
/** A screw shaft, head and washer at one joint are one place to inspect. */
export function groupMaterialFindings(findings){
 const groups=new Map();for(const f of findings){const ids=f.partIds || [],key=ids.map(id=>id.startsWith('connection:')?id.replace(/\/(screw|head|washer)$/,''):id).sort().join('|');
  if(!key){groups.set(f,{...f});continue;}const old=groups.get(key);if(!old)groups.set(key,{...f,partIds:[...ids],pickKeys:[...(f.pickKeys || [])],contactPairs:1});else{old.partIds=[...new Set([...old.partIds,...ids])];old.pickKeys=[...new Set([...old.pickKeys,...(f.pickKeys || [])])];old.contactPairs++;}
 }return [...groups.values()];
}
export function liveMaterialReport(live,report,model,displayName,comps,modules,opts){
 if(!report)return null;const plane=spatialPlaneFindings(live.findings,model),findings=groupMaterialFindings(report.findings || []);
 return {n:plane.length,labels:[...new Set([...hitLabels(plane.flatMap(f=>f.parts || []),comps,modules,opts),...findings.flatMap(f=>f.partIds.map(id=>materialName(id,model,displayName,comps,modules,opts)))])],material:{...report,findings}};
}
