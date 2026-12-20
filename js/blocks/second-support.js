import {compositeToTemplate,instantiateComposite,COMPOSITE_MAX_MODULES} from './module-operations.js';
import {buildFaceCandidate,faceCandidateModel} from './face-candidate.js';
import {loadAssemblyPinScene} from '../blocks3d/assembly-pin-runtime.js';
import {checkMaterialInterference} from './material-interference.js';

import {assemblyWork} from './assembly-membership.js';
import {applyMatrix4} from '../blocks3d/orthogonal-3d.js';

const fail=reason=>({ok:false,reason});
export function armPart(w,id){
 const parts=w.comps.filter(c=>c.moduleId===id);
 const gear=parts.find(c=>c.type==='gear'&&c.p1?.id?.startsWith('ClawLiftAxis'));
 return gear&&parts.find(c=>c.type==='bar'&&c.p1.id===gear.p1.id);
}

// A second connection constrains existing holes, never the assembly parent tree.
export function crossPins(w,id){
 const own=new Set(w.comps.filter(c=>c.moduleId===id).map(c=>c.id));
 return w.modules.flatMap(m=>(m.mount?.face?.selection.axles||[]).flatMap((a,index)=>{
   if(a.locked||!(own.has(a.a[0])||own.has(a.b[0])))return [];
   const owners=[a.a,a.b].map(([part])=>w.comps.find(c=>c.id===part)?.moduleId);
   return owners.some(o=>o!==m.id&&o!==m.mount.to.module)?[{module:m.id,index}]:[];
 }));
}
export function releasePin(w,pin){
 const modules=structuredClone(w.modules);
 const sel=modules.find(m=>m.id===pin.module).mount.face.selection;
 sel.axles.splice(pin.index,1);
 if(!sel.axles.length)delete sel.axles;
 return {...w,modules};
}

async function check(w,pose){
 await loadAssemblyPinScene();
 const active={...w,...assemblyWork(w.comps,w.modules,w)};
 const scene=faceCandidateModel({ok:true,work:active,validation:{checks:[]}},pose);
 if(!scene.solveValidity.valid)return fail('無法核對支點位置，請先確認組立姿態。');
 const model=scene.model;
 const issue=model.geometryDiagnostics?.find(d=>d.code==='axle_invalid');
 if(issue)return fail(issue.reason);
 const findings=checkMaterialInterference(model).findings;
 if(findings.length)return fail('支點或五金發生干涉，請調整升降臂位置。');
 return {ok:true,work:w};
}

export async function addSupport(source,id,example,pose={}){
 const arm=armPart(source,id),left=source.modules.find(m=>m.id===id)?.mount;
 if(!arm||!left?.face)return fail('請先把升降臂固定到底板。');
 if(crossPins(source,id).length)return fail('已接上第二支點。');
 const w=structuredClone(source);
 const deck=left.to.module;
 const raw=example||await (await fetch(new URL('../../examples/lifting-claw-car.json',import.meta.url))).json();
 const full=raw.project||raw;
 if(w.modules.some(m=>m.mount?.face?.childPart?.startsWith('Blank202')&&
    w.modules.find(p=>p.id===m.mount.to.module)?.mount?.to.module===deck&&
    !m.mount.face.selection.axles?.some(a=>!a.locked)))return fail('已有補強板但孔位不同軸，請先調整右軸座。');
 const axle=full.modules.find(m=>m.id==='Sleeve').mount.face.selection.axles.find(a=>!a.locked);
 const makePin=part=>({...structuredClone(axle),a:[arm.id,...axle.a.slice(1)],b:[part,...axle.b.slice(1)]});
 if(w.modules.length+2>COMPOSITE_MAX_MODULES)return fail('右軸座和補強板需要兩個設計，已超過上限。');
 const templateLeft=full.modules.find(m=>m.id==='ClawLift').mount.face;
 const templateRight=full.modules.find(m=>m.id==='Bearing').mount.face;
 const spacing=templateRight.translation.y-templateLeft.translation.y;
 const t=compositeToTemplate(full.comps,full.modules,full.params,'Bearing');
 const part=instantiateComposite(t,{counter:w.counter,existingTokens:new Set([...w.modules,...w.comps].map(c=>c.id).concat(Object.keys(w.params))),place:full.comps.find(c=>c.id===templateRight.childPart).p1});
 const [bearing,sleeve]=part.modules;
 const right=part.comps.find(c=>c.moduleId===bearing.id);
 sleeve.mount.face.selection.axles.push(makePin(sleeve.mount.face.childPart));
 w.comps.push(...part.comps);w.modules.push(...part.modules);Object.assign(w.params,part.params);w.counter=part.counter;
 if(Array.isArray(w.assemblyMembers))w.assemblyMembers.push(bearing.id,sleeve.id);
 const host=w.modules.find(m=>m.id===deck)?.outputs.find(o=>o.id===left.to.output)?.body?.id;
 const plate=w.comps.find(c=>c.id===left.face.childPart);
 const R=left.face.rotation;
 if(!host||!plate||Math.abs(R[2][1]-1)>.0001||Math.abs(R[0][0]-1)>.0001)return fail('請將左軸座底邊立在底板上面，長向對齊。');
 const request={childId:bearing.id,hostEndpoint:{moduleId:deck,partId:host},childEndpoint:{partId:right.id}};
 const selection=structuredClone(templateRight.selection);
 const probe=buildFaceCandidate(w,{...request,selection:{...selection,fastener:undefined,offsetU:0,offsetV:0}});
 if(!probe.ok)return probe;
 const origin=probe.work.modules.find(m=>m.id===bearing.id).mount.face.translation;
 selection.offsetU=left.face.translation.x+plate.p1.x-right.p1.x-origin.x;
 selection.offsetV=left.face.translation.y+spacing-origin.y;
 const result=buildFaceCandidate(w,{...request,selection});
 if(!result.ok)return result;
 return check(structuredClone(result.work),pose);
}


// A fixed pivot may share an axis with a second, independently mounted bearing.
// Only use holes present in both fabrication outlines, never projected grid dots.
export function supportPairs(w,id,model){
 const owner=w.modules.find(m=>m.id===id),deck=owner?.mount?.to.module;
 if(!deck||!model?.materialParts)return [];
 const part=k=>model.materialParts.find(p=>p.partId===k);
 const at=(p,h)=>applyMatrix4(p.pose.matrix,{x:h.x,y:h.y,z:p.geometry.thicknessMm/2});
 const rows=w.modules.flatMap(m=>m.mount?.face?.selection.axles||[]);
 const free=(p,h)=>h.r>=1.5&&h.r<=2&&!rows.some(r=>[r.a,r.b].some(([k,x,y])=>k===p.partId&&Math.hypot(x-h.x,y-h.y)<.01));
 const pairs=[];
 for(const bar of w.comps.filter(c=>c.moduleId===id&&c.type==='bar')){
  if(!w.comps.some(c=>c.moduleId===id&&c!==bar&&[c.p1,c.p2,c.p3].some(p=>p?.id===bar.p1.id&&p.type==='fixed')))continue;
  const a=part(bar.id),ah=a?.geometry.holes.find(h=>Math.hypot(h.x,h.y)<.001&&free(a,h));
  if(!ah)continue;
  const p=at(a,ah);
  for(const m of w.modules){
   const face=m.mount?.face;
   if(!face?.selection.axles?.some(r=>r.locked)||face.selection.axles.length>=32||
     w.modules.find(host=>host.id===m.mount.to.module)?.mount?.to.module!==deck)continue;
   const b=part(face.childPart);
   if(!b)continue;
   for(const h of b.geometry.holes){
    if(!free(b,h))continue;
    const q=at(b,h),d=[q.x-p.x,q.y-p.y,q.z-p.z],span=Math.hypot(...d);
    const gap=span-(a.geometry.thicknessMm+b.geometry.thicknessMm)/2;
    if(gap<-.001||gap>500||[a,b].some(o=>{
      const n=o.pose.matrix.slice(8,11);
      const dot=d.reduce((v,x,i)=>v+x*n[i],0);
      return Math.hypot(...d.map((x,i)=>x-dot*n[i]))>.001;
    }))continue;
    pairs.push({module:m.id,row:{a:[bar.id,ah.x,ah.y],b:[b.partId,h.x,h.y],locked:false,gap:Math.max(0,+gap.toFixed(6))}});
   }
  }
 }
 return pairs;
}

export async function addPin(source,pair,pose={}){
 const w=structuredClone(source);
 const rows=w.modules.find(m=>m.id===pair.module)?.mount?.face?.selection.axles;
 if(!rows||rows.length>=32||rows.some(r=>[r.a,r.b].some(end=>[pair.row.a,pair.row.b].some(q=>q[0]===end[0]&&Math.hypot(q[1]-end[1],q[2]-end[2])<.01))))return fail('轉軸孔已被占用，請重新選取。');
 rows.push(pair.row);
 return check(w,pose);
}

export function supportControls(root,btn,id,{deps,workKey,S,isBench,isCand,st,say,pushUndo,rebuild,draw,syncUI,motorAnglesNow,displayName}){
 if(!root.isConnected||st.selected!==id||isCand())return;
 const snapshot=()=>({comps:S.comps,modules:S.modules,params:S.topo.params,assemblyMembers:S.topo.assemblyMembers,counter:S.counter,fabrication:S.fabrication});
 const original=snapshot(),key=workKey(),pins=crossPins(original,id);
 const pairs=supportPairs(original,id,st.materialModel);
 const valid=()=>root.isConnected&&isBench()&&!isCand()&&st.selected===id&&key===workKey()&&original.counter===S.counter;
 async function apply(pin,pair){
  if(!valid())return say('作品已變動，請重新選取。');
  deps.pause?.();
  const pose={theta:S.theta,motorAngles:motorAnglesNow()};
  try{
   const r=pin?{ok:true,work:releasePin(original,pin)}:pair?await addPin(original,pair,pose):
     await addSupport(original,id,(await import('./examples.js')).getExample('lifting-claw-car')?.snapshot,pose);
   if(!valid())return say('作品已變動，請重新選取。');
   if(!r.ok)return say(r.reason);
   const w=r.work;
   pushUndo();S.comps=w.comps;S.modules=w.modules;S.counter=w.counter;
   S.topo.params=w.params;S.topo.assemblyMembers=w.assemblyMembers;
   rebuild();draw();syncUI(true);deps.scheduleAutosave?.();
   say(pin?'已拔除第二支點，保留兩側軸座。':'已接上第二支點。');
  }catch(e){say('第二支點無法套用：'+e.message);}
 }
 for(const pin of pins)root.appendChild(btn('拔除第二支點'+(pins.length>1?' · '+displayName(pin.module):''),'',()=>apply(pin)));
 for(const pair of pairs)root.appendChild(btn('接上第二支點 · '+displayName(pair.module)+' · '+pair.row.gap+' mm','primary',()=>apply(null,pair)));
 if(!pins.length&&!pairs.length&&armPart(original,id))root.appendChild(btn('接上第二支點（右軸座）','primary',()=>apply()));
}
