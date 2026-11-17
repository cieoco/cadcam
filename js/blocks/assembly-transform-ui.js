import {S,motorAnglesNow} from './state.js';
import * as Settings from './settings.js';
import {assemblyWork,mergeAssemblyWork} from './assembly-membership.js';
import {assemblyTransformFields,transformValues,transformValue,changeTransformValue,buildAssemblyTransform} from './assembly-transform.js';
import {createFaceCandidateTransaction,faceSourceRevision,faceCandidateModel} from './face-candidate.js';
import {confirmMountingChange} from './mounting-review-ui.js';
import {placementFrame} from './placement-plane.js';
import {candidateHostFace,candidateCoverageText} from './face-candidate-view.js';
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
 const source=readSource(),revision=faceSourceRevision(source);let original=transformValues(mod),values=structuredClone(original),candidate=null,serial=0,timer=null,disposed=false,dirty=false;
 const root=node('section'),title=node('strong',`${h.displayName(mod.id)} · 移動／旋轉`),hint=node('p',mod.mount?'箭頭調整組立偏差；圓弧調角。固定方式保持並重新核對。':'拖箭頭移動、拖圓弧旋轉；設計圖尺寸不變。'),details=node('details'),summary=node('summary','精確數值'),status=node('p'),actions=node('div'),yes=node('button','確認調整'),no=node('button','取消調整');
 root.setAttribute('aria-label','零件移動與旋轉');root.style.cssText='padding:10px;border:1px solid #bdd3df;border-radius:12px;margin:8px 0;background:#f7fbfc';hint.style.cssText=status.style.cssText='font-size:13px;margin:6px 0';actions.style.cssText='display:none;gap:8px';yes.style.cssText=no.style.cssText='min-height:44px;flex:1';yes.disabled=true;actions.append(yes,no);details.append(summary);root.append(title,hint,details,status,actions);
 if(mod.mount&&!fields.some(f=>f.rotation))hint.textContent=mod.mount.face.selection.pin?.locked?'插銷已鎖固，只可調整間距；轉向前請先解除鎖固。':'原組立關係已限制轉向；箭頭調整允許的偏差，榫槽同步核對。';
 const inputs=new Map(),labels=new Map(),invalid=new Set(),grid=node('div');grid.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:6px';details.append(grid);
 for(const field of fields){const label=node('label',`${field.label} ${field.rotation?'°':'mm'} `),input=node('input');input.type='number';input.step='any';input.value=String(transformValue(values,field.key));if(field.min!==undefined)input.min=String(field.min);input.setAttribute('aria-label',`${field.label} ${field.rotation?'度':'mm'}`);input.style.cssText='width:100%;box-sizing:border-box;min-height:44px;margin-bottom:6px';label.append(input);if(field.axis)label.style.order=String(xyz.indexOf(field.axis)*2+(field.rotation?1:0));grid.append(label);inputs.set(field.key,input);labels.set(field.key,label);input.onfocus=()=>overlay.select(field.key);input.oninput=()=>{if(input.value===''||!Number.isFinite(input.valueAsNumber)){clearTimeout(timer);invalid.add(field.key);yes.disabled=true;status.textContent='請輸入有效數值。';serial++;candidate=null;return;}invalid.delete(field.key);change(field.key,input.valueAsNumber);};}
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
 const transaction=createFaceCandidateTransaction({readSource,readPose,build:buildAssemblyTransform,review:(a,b)=>confirmMountingChange(a,b,{notify:h.say}),commit:(work,validation,checked)=>{
  const next=mergeAssemblyWork(S.comps,S.modules,S.topo,structuredClone(work));h.pushUndo();S.comps=next.comps;S.modules=next.modules;S.topo=next.topo;h.rebuild({save:false});h.deps.adoptConnectionPose?.(checked.points);dispose();h.draw();h.deps.scheduleAutosave?.();h.syncUI(true);h.say(validation.status==='fail'?'已保存調整；仍有干涉，請查看檢查摘要。':validation.coverage?.notSupported?.length?'已保存調整；部分材料或五金仍待核對。':'已保存調整；已有固定與榫槽已依新位置重新核對。');
 }});
 const overlay=createAssemblyTransformOverlay(h.viewer(),{read:key=>transformValue(values,key),begin:()=>h.deps.pause?.(),change:(key,value)=>change(key,value,true),end:()=>preview(),onSelect:key=>{for(const [id,label]of labels){label.style.background=id===key?'#e0f2fb':'';label.style.boxShadow=id===key?'inset 3px 0 #238bd2':'';label.style.borderRadius='6px';}const field=fields.find(f=>f.key===key);summary.textContent=field?`精確數值 · ${field.label}`:'精確數值';}});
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
  dirty=JSON.stringify(values)!==JSON.stringify(original);actions.style.display=dirty?'flex':'none';yes.disabled=true;candidate=null;serial++;updateInputs(fromHandle);status.textContent=dirty?'正在核對位置、榫槽與干涉…':'';clearTimeout(timer);timer=setTimeout(preview,120);
 }
 async function preview(){
  clearTimeout(timer);if(disposed||invalid.size)return;if(!dirty){h.deps.faceWizardState?.(false);h.push3D();status.textContent='';handles();return;}
  const at=++serial;yes.disabled=true;const result=await transaction.preview({childId:mod.id,values});if(disposed||at!==serial)return;candidate=result;
  if(result.model){h.deps.faceWizardState?.(true,{...result.model,collisionFindings:result.validation?.material?.findings || []});}
  else{h.deps.faceWizardState?.(false);h.push3D();}
  yes.disabled=invalid.size>0||!result.saveable;status.textContent=result.saveable?(result.validation.status==='fail'?'有干涉；請查看標記，確認後才保存。':result.validation.coverage?.notSupported?.length?candidateCoverageText(result).summary:mod.mount?.face?.selection.fastener?'榫槽與留料已重新核對，可確認調整。':'位置已核對，可確認調整。'):(result.reason || result.validation?.checks?.find(c=>c.status==='fail')?.reason || '此位置無法通過固定／榫接核對，請調整。');handles();
 }
 yes.onclick=async()=>{if(invalid.size)return;yes.disabled=true;const result=await transaction.confirm({candidateId:candidate?.candidateId,selectionRevision:candidate?.selectionRevision});if(!result.ok&&!disposed){status.textContent=result.reason;yes.disabled=!candidate?.saveable;}};
 no.onclick=()=>{dispose();h.push3D();h.syncUI(true);};
 function dispose(){if(disposed)return;disposed=true;serial++;clearTimeout(timer);transaction.cancel();overlay.dispose();root.remove();h.deps.faceWizardState?.(false);h.close();}
 handles();
 return {id:mod.id,get dirty(){return dirty;},current:()=>!disposed&&revision===faceSourceRevision(readSource()),attach(parent){if(root.parentElement!==parent)parent.prepend(root);},dispose};
}
