import {buildFaceCandidate,faceSourceRevision} from './face-candidate.js';
import {normalizePlacementPose} from './placement-plane.js';
import {boxFaces} from './face-mate.js';

export const emptyPlacementPose=()=>({translation:{x:0,y:0,z:0},rotationDeg:{x:0,y:0,z:0}});
/** Editable quantities are the saved relationship parameters, never a second transform. */
export function assemblyTransformFields(mod){
 if(!mod.mount)return ['translation','rotationDeg'].flatMap(group=>['x','y','z'].map(axis=>({key:`${group}.${axis}`,label:`${group==='translation'?'移動':'旋轉'} ${axis.toUpperCase()}`,axis,rotation:group==='rotationDeg',group})));
 const s=mod.mount.face?.selection;
 if(!s)return [];
 const fields=[];
 if(s.pin){fields.push({key:'gap',label:'插銷間距',normal:'n',min:0});}
 else if(s.faceRelations?.length)s.faceRelations.forEach((r,i)=>fields.push({key:`faceRelations.${i}.offsetMm`,label:`${{mate:'面對面',flush:'貼齊',center:'置中'}[r.kind]} ${i+1}`,face:r.hostFaces[0],normal:'n'}));
 else {
  fields.push({key:'gap',label:'面間距',normal:'n',min:0});
  if(s.edgeRelations?.length)s.edgeRelations.forEach((r,i)=>fields.push({key:`edgeRelations.${i}.offsetMm`,label:`邊定位 ${i+1}`,edge:r}));
  else fields.push({key:'offsetU',label:'沿面 U',normal:'u'},{key:'offsetV',label:'沿面 V',normal:'v'});
 }
 // Multiple nonparallel face normals fix orientation. A single face leaves a turn about its normal.
 const box={min:{x:-1,y:-1,z:-1},max:{x:1,y:1,z:1}},faces=boxFaces(box),normals=(s.faceRelations || []).map(r=>faces.find(f=>f.id===r.hostFaces[0]).n);
 const fixed=normals.some(a=>normals.some(b=>Math.abs(a.x*b.x+a.y*b.y+a.z*b.z)<.999));
 const basis=faces.find(f=>f.id===s.hostFace),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
 if(s.faceRelations?.length&&!s.edgeRelations?.length)for(const [key,normal]of [['offsetU','u'],['offsetV','v']])if(normals.every(n=>Math.abs(dot(n,basis[normal]))<1e-6))fields.push({key,label:`沿面 ${normal.toUpperCase()}`,normal});
 if(!s.pin?.locked&&!fixed&&normals.every(n=>Math.abs(dot(n,basis.n))>.999))fields.push({key:'rotationDeg',label:'接合轉角',normal:'n',rotation:true});
 return fields;
}
export function transformValues(mod){const values=structuredClone(mod.mount?.face?.selection || mod.placementPose || emptyPlacementPose());if(mod.mount?.face)values.rotationDeg ??= (values.quarterTurns || 0)*90;return values;}
export function transformValue(values,key){return key.split('.').reduce((v,k)=>v?.[k],values) ?? 0;}
export function changeTransformValue(values,key,value){const next=structuredClone(values),path=key.split('.'),last=path.pop();let at=next;for(const k of path)at=at[k];at[last]=value;return next;}
export function buildAssemblyTransform(source,{childId,values}={}){
 const mod=source.modules.find(m=>m.id===childId),revision=JSON.stringify(values);
 const fail=reason=>({ok:false,saveable:false,reason,validation:{status:'fail',checks:[{status:'fail',reason}]}});
 if(!mod)return fail('零件已不存在。');
 if(!mod.mount){
  const pose=normalizePlacementPose(values);if(!pose)return fail('移動或角度數值無效。');
  const work=structuredClone(source);work.modules.find(m=>m.id===childId).placementPose=pose;
  return {ok:true,sourceRevision:faceSourceRevision(source),selectionRevision:revision,work,validation:{status:'not_checked',checks:[{status:'pass',code:'free_placement_valid'}]}};
 }
 if(!mod.mount.face)return fail('此舊接合請先使用既有定位設定調整，不會自動拆除。');
 // Only expose relation scalars, preserving endpoint identity, locking and fastening settings.
 let selection=structuredClone(mod.mount.face.selection);
 for(const field of assemblyTransformFields(mod)){
  const value=transformValue(values,field.key);
  if(!Number.isFinite(value)||Math.abs(value)>1e6||field.min!==undefined&&value<field.min)return fail('組立偏差或角度超出有效範圍。');
  selection=changeTransformValue(selection,field.key,value);
 }
 const target=mod.mount.to;
 return buildFaceCandidate(source,{childId,reselect:true,hostEndpoint:{moduleId:target.module,outputId:target.output,...(target.frame?{frame:target.frame,frameEdge:target.frame.edge}:{})},childEndpoint:{partId:mod.mount.face.childPart},selection});
}
