import {assemblyWork,changeAssemblyMembership} from './assembly-membership.js';
import {createDesignInstance} from './design-instances.js';
import {prepareDesignPlacement} from './design-placement.js';
import {faceCandidateModel} from './face-candidate.js';
import {insertOffset,translateModule,translateComposite} from './module-operations.js';
import {pointKeysFor} from './part-types.js';
import {PLACEMENT_PLANES,placementFrame} from './placement-plane.js';
import {applyMatrix4} from '../blocks3d/orthogonal-3d.js';

const MARGIN_MM=40;

export function livePlacementCandidateModel(candidate,pose){
  const {work}=candidate;
  return faceCandidateModel({work:{...work,...assemblyWork(work.comps,work.modules,work.topo),includeSpareFrames:true}},pose);
}

// Project the solved world geometry back onto the two axes on which a free
// module can translate. For YZ, the sideways clearance is along world Y.
function placementBounds(comps,modules,materialParts,plane){
  const {d,n}=placementFrame(plane);
  const lo={x:Infinity,y:Infinity},hi={x:-Infinity,y:-Infinity};
  const add=({x,y,z})=>{
    const u=x*d.x+y*d.y+z*d.z,v=x*n.x+y*n.y+z*n.z;
    lo.x=Math.min(lo.x,u);hi.x=Math.max(hi.x,u);
    lo.y=Math.min(lo.y,v);hi.y=Math.max(hi.y,v);
  };
  const represented=new Set();
  for(const {geometry,pose,moduleId} of materialParts){
    if(!geometry.outlines?.length)continue;
    represented.add(moduleId || null);
    for(const ring of geometry.outlines)for(const p of ring){
      add(applyMatrix4(pose.matrix,{...p,z:0}));
      add(applyMatrix4(pose.matrix,{...p,z:geometry.thicknessMm}));
    }
  }
  // Legacy schematic parts may have no material outline.
  for(const comp of comps){
    if(represented.has(comp.moduleId || null))continue;
    const mod=modules.find(m=>m.id===comp.moduleId);
    const frame=placementFrame(mod?.placementPlane || 'xy');
    for(const key of pointKeysFor(comp)){
      const p=comp[key];
      if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;
      const {d,n}=frame;
      add({x:p.x*d.x+p.y*n.x,y:p.x*d.y+p.y*n.y,z:p.x*d.z+p.y*n.z});
    }
  }
  return Number.isFinite(lo.x)?[{type:'bar',p1:lo,p2:hi}]:[];
}

export function buildLivePlacementCandidate(source,{id,plane,targetModuleId,pose,layout=true}={}){
  if(!PLACEMENT_PLANES.includes(plane))return {ok:false,reason:'請選擇放入方向'};
  const work=structuredClone(source);
  const sourceId=work.modules.find(m=>m.id===id)?.designInstance?.sourceId || id;
  const original=work.modules.find(m=>m.id===sourceId);
  if(!original||!work.comps.some(c=>c.moduleId===sourceId))return {ok:false,reason:'找不到有零件的來源設計'};
  const prior=assemblyWork(work.comps,work.modules,work.topo);
  const repeated=prior.modules.some(m=>m.id===sourceId);
  let next=work,moduleId=sourceId;
  if(repeated){
    const instance=createDesignInstance(work,sourceId);
    if(!instance.ok)return {ok:false,reason:instance.reason};
    next=instance;
    moduleId=instance.moduleId;
  }else{
    const prepared=prepareDesignPlacement(work,sourceId);
    if(!prepared.ok)return {ok:false,reason:prepared.reason};
    next=prepared;
  }
  const placed={comps:next.comps,modules:next.modules.map(m=>m.id===moduleId?{...m,placementPlane:plane}:m),
    topo:next.topo,counter:next.counter,fabrication:work.fabrication,exportSettings:work.exportSettings,stockMm:work.stockMm,joint:work.joint};
  const membership=changeAssemblyMembership(placed.comps,placed.modules,placed.topo,moduleId,true);
  placed.topo={...placed.topo,assemblyMembers:membership.members};
  const candidate={ok:true,sourceId,moduleId,plane,work:placed,repeated};
  // 直接定位到板面時，接合位置由選面決定，不需要先排開。
  if(!prior.comps.length||!layout)return candidate;
  // An existing mount defines the family's saved pose, including its host.
  if(!repeated&&original.mount)return candidate;
  // A free base carries everything mounted on it. It keeps its saved place unless that is taken.
  const family=new Set([moduleId]);
  if(!repeated)for(let n=0;n!==family.size;){n=family.size;for(const m of placed.modules)if(family.has(m.mount?.to?.module))family.add(m.id);}
  const mine=m=>family.has(m),own=placed.comps.filter(c=>mine(c.moduleId));
  const {model}=livePlacementCandidateModel(candidate,pose);
  const material=model?.materialParts || [];
  const existing=placementBounds(prior.comps,prior.modules,material.filter(p=>!mine(p.moduleId)),plane);
  const incoming=placementBounds(own,placed.modules,material.filter(p=>mine(p.moduleId)),plane);
  const target=targetModuleId&&placementBounds(prior.comps.filter(c=>c.moduleId===targetModuleId),prior.modules,
    material.filter(p=>p.moduleId===targetModuleId),plane);
  const {dx,dy}=insertOffset(existing,incoming,MARGIN_MM,placed.topo.params,{sideBySide:true});
  const targetOffset=target?.length?insertOffset(target,incoming,MARGIN_MM,placed.topo.params,{sideBySide:true}).dy:dy;
  if(family.size===1){placed.comps=translateModule(placed.comps,moduleId,dx,targetOffset);return candidate;}
  const [a]=existing,[b]=incoming;
  if(!a||!b||['x','y'].some(k=>a.p2[k]<=b.p1[k]||b.p2[k]<=a.p1[k]))return candidate;
  const moved=translateComposite(own,placed.modules.filter(m=>mine(m.id)),dx,targetOffset);
  placed.comps=placed.comps.map(c=>moved.comps.find(x=>x.id===c.id)||c);
  placed.modules=placed.modules.map(m=>moved.modules.find(x=>x.id===m.id)||m);
  return candidate;
}
