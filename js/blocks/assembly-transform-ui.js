import {S,motorAnglesNow} from './state.js';
import * as Settings from './settings.js';
import {assemblyWork,mergeAssemblyWork} from './assembly-membership.js';
import {assemblyTransformFields,transformValues,transformValue,changeTransformValue,buildAssemblyTransform} from './assembly-transform.js';
import {createFaceCandidateTransaction,faceSourceRevision,faceCandidateModel} from './face-candidate.js';
import {confirmMountingChange} from './mounting-review-ui.js';
import {placementFrame} from './placement-plane.js';
import {candidateHostFace} from './face-candidate-view.js';
import {createAssemblyTransformOverlay} from '../blocks3d/assembly-transform-overlay.js';
import {applyMatrix4} from '../blocks3d/orthogonal-3d.js';

const xyz=['x','y','z'],zero={x:0,y:0,z:0},unit=k=>({...zero,[k]:1});
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const localVector=(f,p)=>Object.fromEntries(xyz.map(k=>[k,f.d[k]*p.x+f.n[k]*p.y+f.m[k]*p.z]));
const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
/** One isolated transaction for both handles and exact fields; saved fastening is retained. */
export function openAssemblyTransform(h,mod){
 const fields=assemblyTransformFields(mod);if(!fields.length)return null;
 h.deps.pause?.();
 const readSource=()=>({...assemblyWork(S.comps,S.modules,S.topo),topo:S.topo,params:S.topo.params,fabrication:S.fabrication,exportSettings:Settings.exportSettings(),stockMm:Number(S.fabrication?.cnc?.stockThicknessMm)||3,joint:S.fabrication?.joint});
 const readPose=()=>h.deps.connectionPose?.()||{theta:S.theta,motorAngles:motorAnglesNow()};
 let source=readSource(),revision=faceSourceRevision(source),original=transformValues(mod),values=structuredClone(original),candidate=null,serial=0,timer=null,disposed=false,dirty=false,finishing=null,commitRevision=-1,previewSequence=0;
 const root=node('section'),title=node('strong',`${h.displayName(mod.id)} · 移動／旋轉`),hint=node('p','放開即保存 · 數值按 Enter 或離開欄位套用'),details=node('details'),summary=node('summary','精確數值'),status=node('p');
 root.setAttribute('aria-label','零件移動與旋轉');root.style.cssText='padding:10px;border:1px solid #bdd3df;border-radius:12px;margin:8px 0;background:#f7fbfc';hint.style.cssText=status.style.cssText='font-size:13px;margin:6px 0';details.append(summary);root.append(title,hint,details,status);
 if(mod.mount&&!fields.some(f=>f.rotation))hint.textContent=mod.mount.face.selection.pin?.locked?'插銷已鎖固，只可調整間距；轉向前請先解除鎖固。':'原組立關係已限制轉向；箭頭調整允許的偏差，榫槽同步核對。';
 const inputs=new Map(),labels=new Map(),invalid=new Set(),grid=node('div');grid.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:6px';details.append(grid);
 for(const field of fields){const label=node('label',`${field.label} ${field.rotation?'°':'mm'} `),input=node('input');input.type='number';input.step='any';input.value=String(transformValue(values,field.key));if(field.min!==undefined)input.min=String(field.min);input.setAttribute('aria-label',`${field.label} ${field.rotation?'度':'mm'}`);input.style.cssText='width:100%;box-sizing:border-box;min-height:44px;margin-bottom:6px';label.append(input);if(field.axis)label.style.order=String(xyz.indexOf(field.axis)*2+(field.rotation?1:0));grid.append(label);inputs.set(field.key,input);labels.set(field.key,label);input.onfocus=()=>overlay.select(field.key);input.oninput=()=>{if(input.value===''||!Number.isFinite(input.valueAsNumber)){clearTimeout(timer);invalid.add(field.key);status.textContent='請輸入有效數值。';serial++;candidate=null;return;}invalid.delete(field.key);change(field.key,input.valueAsNumber);};input.onchange=()=>finish();input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();return finish();}if(e.key==='Escape'){e.preventDefault();e.stopPropagation();rollback('已取消調整。');}};}
 let scene=null;
 const initial=buildAssemblyTransform(source,{childId:mod.id,values});
 try{if(initial.ok)scene={...initial,...faceCandidateModel(initial,readPose())};}catch{}
 const model=scene?.model || h.model();
 const parts=(model?.materialParts || []).filter(p=>p.moduleId===mod.id),points=parts.flatMap(p=>p.geometry.outlines.flatMap(r=>r.map(q=>applyMatrix4(p.pose.matrix,{...q,z:p.geometry.thicknessMm/2}))));
 const center=points.length?Object.fromEntries(xyz.map(k=>[k,(Math.min(...points.map(p=>p[k]))+Math.max(...points.map(p=>p[k])))/2])):null;
 // Rotate free designs about their visible center, not a distant drawing origin.
 const frame=!mod.mount?placementFrame(mod.placementPlane || 'xy',mod.placementPose):null;
 const pivot=mod.placementPose?.pivot || (center&&frame?Object.fromEntries(['d','n','m'].map((a,i)=>[xyz[i],xyz.reduce((sum,k)=>sum+(center[k]-frame.origin[k])*frame[a][k],0)])):null);
 if(!mod.mount&&pivot){const base=placementFrame(mod.placementPlane || 'xy'),a=localVector(frame,pivot),b=localVector(base,pivot);values.pivot={...pivot};if(!mod.placementPose?.pivot)for(const k of xyz){const n=frame.origin[k]+a[k]-b[k];values.translation[k]=Math.abs(n)<1e-10?0:n;}original=structuredClone(values);for(const [key,input]of inputs)input.value=String(transformValue(values,key));}
 const makeTransaction=()=>createFaceCandidateTransaction({readSource,readPose,build:buildAssemblyTransform,review:(a,b)=>commitRevision===serial&&confirmMountingChange(a,b,{notify:h.say}),commit:(work,validation,checked)=>{
  const next=mergeAssemblyWork(S.comps,S.modules,S.topo,structuredClone(work)),focused=[...inputs.values()].includes(document.activeElement)?document.activeElement:null;
  h.pushUndo();S.comps=next.comps;S.modules=next.modules;S.topo=next.topo;h.rebuild({save:false});h.deps.adoptConnectionPose?.(checked.points);
  mod=S.modules.find(m=>m.id===mod.id);source=readSource();revision=faceSourceRevision(source);original=transformValues(mod);values=structuredClone(original);scene=checked;candidate=null;dirty=false;invalid.clear();serial++;transaction=makeTransaction();updateInputs(true);
  h.deps.faceWizardState?.(false);h.draw();h.deps.scheduleAutosave?.();h.syncUI(true);focused?.focus?.();handles();
  status.textContent=validation.coverage?.notSupported?.length?'已自動保存；部分材料或五金仍待核對。':'已自動保存，可按復原還原。';h.say(status.textContent,{toast:false});
 }});
 let transaction=makeTransaction();
 const overlay=createAssemblyTransformOverlay(h.viewer(),{read:key=>transformValue(values,key),begin:()=>h.deps.pause?.(),change:(key,value)=>change(key,value,true),end:cancel=>cancel?rollback('已取消調整。'):finish(),onSelect:key=>{for(const [id,label]of labels){label.style.background=id===key?'#e0f2fb':'';label.style.boxShadow=id===key?'inset 3px 0 #238bd2':'';label.style.borderRadius='6px';}const field=fields.find(f=>f.key===key);summary.textContent=field?`精確數值 · ${field.label}`:'精確數值';}});
 function handles(){
  if(!center)return;
  const active=candidate?.model?candidate:scene,part=(active?.model?.materialParts || parts).find(p=>p.moduleId===mod.id&&p.partId===(mod.mount?.face?.childPart==='frame'?`${mod.id}-frame`:mod.mount?.face?.childPart || parts[0]?.partId));
  let origin=center;
  if(!mod.mount&&pivot){const f=placementFrame(mod.placementPlane || 'xy',values);if(!f)return;const v=localVector(f,pivot);origin=Object.fromEntries(xyz.map(k=>[k,f.origin[k]+v[k]]));}
  else if(part&&parts[0]){const g=part.geometry,b=g.outlines.flat(),hole=original.pin&&g.holes.find(p=>p.id===original.pin.childHole),p=hole?{x:hole.x,y:hole.y,z:g.thicknessMm/2}:{x:(Math.min(...b.map(p=>p.x))+Math.max(...b.map(p=>p.x)))/2,y:(Math.min(...b.map(p=>p.y))+Math.max(...b.map(p=>p.y)))/2,z:g.thicknessMm/2};origin=applyMatrix4(part.pose.matrix,p);}
  const configured=fields.map(field=>{
   let axis;
   if(!mod.mount){if(!field.rotation)axis=unit(field.axis);else{const a=values.rotationDeg,plane=placementFrame(mod.placementPlane || 'xy'),z=a.z*Math.PI/180,y=a.y*Math.PI/180;const local=field.axis==='x'?{x:Math.cos(z)*Math.cos(y),y:Math.sin(z)*Math.cos(y),z:-Math.sin(y)}:field.axis==='y'?{x:-Math.sin(z),y:Math.cos(z),z:0}:unit('z');axis=localVector(plane,local);}}
   else {const f=active&&candidateHostFace(active,field.face || original.hostFace);if(f)axis=field.edge?cross(f.n,localHost(field.edge.host.direction,active)):f[field.normal];}
   return {...field,axis,short:field.axis?(field.rotation?'↻ ':'')+field.axis.toUpperCase():field.rotation?'↻ '+field.label:field.label};
  }).filter(f=>f.axis);
  overlay.set({origin,fields:configured});
 }
 function localHost(v,active){const f=candidateHostFace(active,'top');return f?Object.fromEntries(xyz.map(k=>[k,f.u[k]*v.x+f.v[k]*v.y+f.n[k]*v.z])):v;}
 function updateInputs(force=false){for(const [key,input]of inputs)if(force||document.activeElement!==input)input.value=String(transformValue(values,key));}
 function change(key,value,fromHandle=false){
  if(disposed)return;
  values=changeTransformValue(values,key,value);if(fromHandle)invalid.delete(key);
  dirty=JSON.stringify(values)!==JSON.stringify(original);candidate=null;serial++;updateInputs(fromHandle);status.textContent=dirty?'正在核對位置、榫槽與干涉…':'';clearTimeout(timer);timer=setTimeout(preview,120);
 }
 async function preview(){
  clearTimeout(timer);if(disposed||invalid.size)return null;if(!dirty){h.deps.faceWizardState?.(false);h.push3D();status.textContent='';handles();return null;}
  const at=serial,request=++previewSequence,result=await transaction.preview({childId:mod.id,values});if(disposed||at!==serial||request!==previewSequence)return null;candidate=result;
  if(result.model)h.deps.faceWizardState?.(true,{...result.model,collisionFindings:result.validation?.material?.findings || []});
  else{h.deps.faceWizardState?.(false);h.push3D();}
  status.textContent=result.saveable&&result.validation.status!=='fail'?'預覽中；完成操作即保存。':failureReason(result);handles();return result;
 }
 function failureReason(result){return result?.reason || result?.validation?.checks?.find(c=>c.status==='fail')?.reason || (result?.validation?.status==='fail'?'此位置有干涉，不能自動保存。':'此位置無法通過固定／榫接核對。');}
 function rollback(reason){
  if(disposed)return;clearTimeout(timer);serial++;transaction.cancel();candidate=null;invalid.clear();dirty=false;
  if(revision!==faceSourceRevision(readSource())){dispose();h.push3D();h.syncUI(true);h.say(reason);return;}
  values=structuredClone(original);transaction=makeTransaction();updateInputs(true);h.deps.faceWizardState?.(false);h.push3D();handles();status.textContent=reason;h.say(reason,{toast:false});
 }
 function finish(){
  clearTimeout(timer);if(disposed)return Promise.resolve();if(invalid.size){rollback('數值無效，已還原原位置。');return Promise.resolve();}if(!dirty){transaction.cancel();transaction=makeTransaction();previewSequence++;candidate=null;h.deps.faceWizardState?.(false);h.push3D();handles();status.textContent='';return Promise.resolve();}
  const at=serial;if(finishing?.revision===at)return finishing.promise;
  const promise=(async()=>{
   const result=await preview();if(disposed||at!==serial)return;
   if(!result?.saveable||result.validation?.status==='fail'){rollback(`${failureReason(result)} 已還原原位置。`);return;}
   commitRevision=at;const saved=await transaction.confirm({candidateId:result.candidateId,selectionRevision:result.selectionRevision});
   if(!saved.ok&&!disposed&&at===serial)rollback(`${saved.reason} 已還原原位置。`);
  })();finishing={revision:at,promise};return promise;
 }
 function dispose(){if(disposed)return;disposed=true;serial++;clearTimeout(timer);transaction.cancel();overlay.dispose();root.remove();h.deps.faceWizardState?.(false);h.close();}
 handles();
 return {id:mod.id,finish,get dirty(){return dirty;},current:()=>!disposed&&revision===faceSourceRevision(readSource()),attach(parent){if(root.parentElement!==parent)parent.prepend(root);},dispose};
}
