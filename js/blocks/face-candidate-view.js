/** SVG representation only: world points come from the common material + pose. */
import {applyMatrix4} from '../blocks3d/orthogonal-3d.js';
import {materialCircleContour,normalizeMaterialVoids} from './material-voids.js';
import {boxFaces} from './face-mate.js';
import {machiningOutsideMaterial,nonBlockingMaterialCoverage} from './face-material-coverage.js';
export function candidateCoverageText(candidate){
 const rows=candidate.validation?.coverage?.notSupported || [];
 const isSyringe=r=>r.code==='material_kind_not_supported'&&r.kind==='syringe',hasSyringe=rows.some(isSyringe);
 const hardwareOnly=rows.every(r=>nonBlockingMaterialCoverage(r,false,rows));
 if(hardwareOnly&&rows.some(r=>r.kind==='slider'))return {hardwareOnly,summary:'滑軌、滑塊及部分配件的干涉未驗證。',title:'未檢查滑軌／五金 '+rows.length+' 項'};
 const machining=rows.filter(machiningOutsideMaterial).length;
 return {hardwareOnly,summary:machining?'加工孔超出材料；可保存定位，固定與加工仍待修正，干涉未完整驗證。':hardwareOnly?(hasSyringe?'板件已檢查；針筒／管夾與部分五金干涉未驗證。':'板件未發現穿入；部分五金未檢查。'):'部分板件材料或姿態尚未驗證。',title:machining?`加工待修正 ${machining} 件／未檢查 ${rows.length-machining} 項`:`未檢查${hardwareOnly?(hasSyringe?'針筒／五金':'五金'):'材料'} ${rows.length} 項`};
}
export const candidateConfirmLabel=(candidate,pending=false)=>!pending&&candidate?.saveable&&candidate.validation?.status==='fail'?'接上（有干涉）':'接上';
/** Face names and U/V belong to the selected home XY box, not a member AABB. */
export function candidateSurfacePoint(candidate,p,endpoint='host'){
 const surface=candidate[endpoint+'Surface'],reference=candidate[endpoint+'Reference'];
 const part=candidate.model?.materialParts.find(p=>p.partId===(surface?.framePartId || surface?.compId));
 if(!part||!reference)return null;
 const {origin,angle}=reference,c=Math.cos(angle),s=Math.sin(angle),t=part.geometry.thicknessMm;
 const local=p=>({x:(p.x-origin.x)*c+(p.y-origin.y)*s,y:-(p.x-origin.x)*s+(p.y-origin.y)*c,z:p.z+t/2});
 return applyMatrix4(part.pose.matrix,local(p));
}
export const candidateHostPoint=(candidate,p)=>candidateSurfacePoint(candidate,p,'host');
export function candidateHostFace(candidate,faceId){
 const face=candidate.hostSurface&&boxFaces(candidate.hostSurface.box).find(f=>f.id===faceId);if(!face)return null;
 const center=candidateHostPoint(candidate,face.center);if(!center)return null;
 const axis=v=>{const q=candidateHostPoint(candidate,{x:face.center.x+v.x,y:face.center.y+v.y,z:face.center.z+v.z});return {x:q.x-center.x,y:q.y-center.y,z:q.z-center.z};};
 return {center,u:axis(face.u),v:axis(face.v),n:axis(face.n)};
}
export function candidateMaterialFaces(model){
 const faces=[];
 for(const part of model.materialParts || []){
  const g=part.geometry,world=(p,z)=>applyMatrix4(part.pose.matrix,{...p,z});
  let voids=[],unsupported=false;
  try{voids=normalizeMaterialVoids([...g.holes.map(h=>({points:materialCircleContour(h),circle:h})),...g.cutouts.map(c=>({points:c.points}))]).map(v=>v.points);}catch(_){unsupported=true;}
  const add=rings=>faces.push({partId:part.partId,pickKey:part.pickKey,kind:g.kind,color:part.color || '#8799aa',unsupported,rings});
  if(g.solid?.kind==='pan-head'){
   const sections=g.solid.profile.filter(([r])=>r>0).slice().sort((a,b)=>a[1]-b[1]);
   const rings=sections.map(([r,z])=>materialCircleContour({x:0,y:0,r}).map(p=>world(p,z)));
   for(const ring of [rings[0],rings.at(-1)])add([ring]);
   const sides=[];for(let j=0;j<rings.length-1;j++)rings[j].forEach((p,i)=>sides.push([p,rings[j][(i+1)%rings[j].length],rings[j+1][(i+1)%rings[j].length],rings[j+1][i]]));add(sides);continue;
  }
  // All disjoint islands share one evenodd face: unrelated voids cannot turn
  // into additional material islands outside a single outline.
  for(const z of [0,g.thicknessMm])add([...g.outlines,...voids].map(r=>r.map(p=>world(p,z))));
  for(const ring of g.outlines){
   add(ring.map((p,i)=>[world(p,0),world(ring[(i+1)%ring.length],0),world(ring[(i+1)%ring.length],g.thicknessMm),world(p,g.thicknessMm)]));
  }
 }
 return faces;
}
