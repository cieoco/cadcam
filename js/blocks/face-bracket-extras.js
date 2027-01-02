import {machinedComps} from './used-holes.js';
import {tabNutPlans} from './tab-nut-plan.js';
import {omittableGridHoles} from './tab-nut-contact.js';
import { readConnectionDescriptor } from './connection-descriptor.js';
/** Recompute confirmed drilling against current stock; stale/invalid plans produce no holes. */
import { buildMountSurfaces, findMountSurface } from './mount-surfaces.js';
import { planFaceBrackets } from './face-bracket-geometry.js?v=20261008_bracket3d';

function rawPlan(comps, modules, params, mod, opts={}, drilledNow=()=>machinedComps(comps,modules,params)) {
  if (!mod?.mount?.face?.selection?.brackets?.enabled) return null;
  const descriptor=readConnectionDescriptor({comps,modules,childId:mod.id,mount:mod.mount});
  if(!descriptor.capabilities.drilling)return {ok:false,reason:descriptor.diagnostics[0]?.message || '找不到支援開孔的接合板',diagnostics:descriptor.diagnostics};
  const drilled=drilledNow();
  const surfacesOf=(id,partId)=>buildMountSurfaces({comps:drilled,modules,params,moduleId:id,partId,exportSettings:opts.exportSettings || {},thicknessMm:opts.stockMm || 3,drilling:true}).surfaces || [];
  const host=findMountSurface(surfacesOf(mod.mount.to.module),mod.mount.to);
  const part=descriptor.child.partId, own=surfacesOf(mod.id,part);
  const child=own.find(s=>part && part!=='frame'?s.compId===part:s.kind==='frame');
  if (!host || !child || host.body?.kind==='rack' || child.body?.kind==='rack') return {ok:false,reason:'找不到支援開孔的接合板'};
  const {face}=mod.mount, settings=face.selection.brackets;
  const standard=surface=>comps.find(c=>c.id===surface.compId)?.standardBlank?.kind==='plate';
  const fitToEdge=settings.fitToEdge===true && standard(host) && standard(child);
  const plan=(h,c)=>planFaceBrackets(h,c,face,settings.offsets,true,{joint:opts.joint,connectionId:descriptor.id,fitToEdge});
  let result=plan(host,child);
  if (!result.boundarySide) return {...result,host,child};

  // Include existing tab slots and bolts on either plate, including peer
  // contacts. These are machining features and can never be cleared as grid holes.
  const surfaces={host:{...host},child:{...child}};
  const tabs=tabNutPlans(comps,modules,params,opts);
  for(const surface of Object.values(surfaces)){
    for(const tab of tabs.filter(p=>p.ok)){
      if(tab.host.compId===surface.compId){
        surface.cutouts=[...(surface.cutouts || []),...tab.hostGeometry.cutouts.filter(c=>!(tab.host.cutouts || []).some(h=>h.id===c.id))];
        surface.holes=[...surface.holes,...tab.hostGeometry.holes.filter(h=>!tab.host.holes.some(q=>q.id===h.id))];
      }
      if(tab.child.compId===surface.compId){
        // Reserve the nut channel and tab roots on the mating upright.
        surface.cutouts=[...(surface.cutouts || []),...tab.features.child.map(points=>({points}))];
      }
    }
  }
  result=plan(surfaces.host,surfaces.child);
  if(result.ok || !result.brackets.length) return {...result,host,child};
  // Remove only unused standard grid holes inside the drilling clearance of
  // these exact slots. Repeat all geometric checks on that final hole list.
  const omittedHoles={host:[],child:[]};
  for(const role of ['host','child']){
    const surface=surfaces[role],eligible=omittableGridHoles(surface,comps,modules,params);
    const drilling=result.brackets.map(b=>b[role+'Hole']);
    surface.holes=surface.holes.filter(h=>{
      if(!eligible.has(h.id) || !drilling.some(p=>Math.hypot(h.x-p.x,h.y-p.y)<h.r+result.spec.diameter/2+result.spec.web)) return true;
      omittedHoles[role].push(h.id);
      return false;
    });
  }
  if(omittedHoles.host.length || omittedHoles.child.length){
    const fitted=plan(surfaces.host,surfaces.child);
    return {...fitted,host,child,...(fitted.ok?{omittedHoles}:{})};
  }
  return {...result,host,child};
}

// 同一份作品的角碼規劃：每個模組的原始規劃與開孔判定只算一次。faceBracketPlan 要和其他每組比對孔距，
// 原本每組都重算所有其他組（模組多時呈平方成長，例如四軸機械臂載入要數秒）；一次規劃多組時請共用 planner。
function bracketPlanner(comps, modules, params, opts={}) {
  let drilled;const raw=new Map(),drilledNow=()=>drilled ??= machinedComps(comps,modules,params);
  const get=m=>{if(!raw.has(m))raw.set(m,rawPlan(comps,modules,params,m,opts,drilledNow));return raw.get(m);};
  return mod=>checkPeers(get(mod),mod,modules,get);
}
export function faceBracketPlan(comps, modules, params, mod, opts={}) {
  return bracketPlanner(comps,modules,params,opts)(mod);
}
/** 一次規劃全部模組（Map：模組 id → 規劃；未啟用角碼的模組為 null）。 */
export function faceBracketPlans(comps, modules, params, opts={}) {
  const plan=bracketPlanner(comps,modules,params,opts);
  return new Map((modules || []).map(m=>[m.id,plan(m)]));
}
function checkPeers(plan, mod, modules, get) {
  if(!plan?.ok) return plan;
  for(const other of modules) {
    if(other.id===mod.id) continue;
    const p=get(other);
    if(!p?.ok) continue;
    for(const [surface,holes] of [[plan.host,plan.hostHoles],[plan.child,plan.childHoles]]) {
      for(const [target,existing] of [[p.host,p.hostHoles],[p.child,p.childHoles]]) {
        if(surface.moduleId===target.moduleId && surface.compId===target.compId && holes.some(h=>existing.some(q=>Math.hypot(h.x-q.x,h.y-q.y)<plan.spec.diameter+plan.spec.web)))
          return {...plan,ok:false,reason:'孔位與另一組角碼太接近',hostHoles:[],childHoles:[]};
      }
    }
  }
  return plan;
}

export function appendFaceBracketHoles(extras, comps, modules, params, opts={}) {
  extras.adapters ||= [];
  const planOf=bracketPlanner(comps,modules,params,opts);
  for(const mod of modules || []) {
    const plan=planOf(mod);
    if (!plan?.ok) {if(plan)(extras.diagnostics ||= []).push({status:'fail',code:'face_fastener_invalid',moduleId:mod.id,reason:plan.reason});continue;}
    extras.adapters.push({moduleId:mod.id,connectionId:`connection:${mod.id}`,kind:plan.spec.facePrint?'printed':'bracket-m3',
      ...(plan.spec.facePrint?{facePrint:plan.spec.facePrint,tiltDeg:plan.spec.facePrint.angle-90,wallMm:plan.spec.thicknessMm}:{}),
      hostCompId:plan.host.compId,hostPartName:plan.host.kind==='frame'?plan.host.framePartId:null,
      childPart:plan.child.kind==='frame'?`${mod.id}-frame`:plan.child.compId,
      holesPerFlange:plan.spec.facePrint?1:plan.physical.length,holeDiameterMm:plan.spec.diameter,physical:plan.physical,spec:plan.spec});
    for(const [role,holes] of [['host',plan.hostHoles],['child',plan.childHoles]]) {
      const surface=plan[role], omitted=plan.omittedHoles?.[role];
      if(omitted?.length){
        extras.bracketGridOmissions ||= {};
        const item=extras.bracketGridOmissions[surface.compId] ||= {surface,ids:[]};
        item.ids.push(...omitted);
      }
      if(surface.kind==='frame') {
        const nodes=holes.map(p=>({...p,holeDiameterMm:p.diameterMm,holeLayer:'ADAPTER_HOLE',outlineExempt:true}));
        const owner=modules.find(m=>m.id===surface.moduleId);
        if(owner?.mount) (extras.frameNodes[surface.moduleId] ||= []).push(...nodes);
        else extras.worldFrameNodes.push(...nodes);
      } else if(surface.body?.kind==='bar') {
        const c=comps.find(c=>c.id===surface.compId),a=c.p1,b=c.p2,len=Math.hypot(b.x-a.x,b.y-a.y);
        if(!len) continue;
        (extras.linkHoles[c.id] ||= []).push(...holes.map(p=>({...p,u:((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/len,v:((p.y-a.y)*(b.x-a.x)-(p.x-a.x)*(b.y-a.y))/len,diameterMm:p.diameterMm})));
      } else if(surface.body?.kind==='triangle') {
        (extras.plateHoles[surface.compId] ||= []).push(...holes.map(p=>({...p,x:p.x,y:p.y,diameterMm:p.diameterMm})));
      }
    }
  }
  return extras;
}

/** Read-only diagnosis also covers older placements without confirmed drilling. */
export function faceBracketStatus(comps, modules, params, mod, opts={}) {
  if(mod?.mount?.face?.selection?.fastener){const plans=tabNutPlans(comps,modules,params,opts).filter(p=>p.moduleId===mod.id),p=plans.find(p=>!p.ok)||plans[0];return {fixed:!!p?.ok,configurable:false,reason:p?.ok?'榫槽／M3：幾何已檢查，實物試切待驗證':`榫槽暫停輸出：${p?.reason || '接合不存在'}`};}
  const confirmed=faceBracketPlan(comps,modules,params,mod,opts);
  if(confirmed)return {fixed:confirmed.ok,reason:confirmed.ok?`${confirmed.spec.facePrint?confirmed.spec.label:'角碼'} ${confirmed.brackets.length} 顆 · 兩板固定孔已生成 Ø3.2 mm`:`角碼孔暫停輸出：${confirmed.reason}`};
  if(!mod?.mount?.face)return {fixed:false,reason:'尚未設定接合面'};
  const descriptor=readConnectionDescriptor({comps,modules,childId:mod.id,mount:mod.mount});
  if(!descriptor.capabilities.drilling)return {fixed:false,configurable:false,reason:descriptor.diagnostics[0]?.message || '找不到支援開孔的接合板',diagnostics:descriptor.diagnostics};
  const selection=mod.mount.face.selection;
  const candidate={...mod,mount:{...mod.mount,face:{...mod.mount.face,selection:{...selection,brackets:{enabled:true,fitToEdge:true,childPart:descriptor.child.partId,offsets:{}}}}}};
  const plan=faceBracketPlan(comps,modules.map(m=>m.id===mod.id?candidate:m),params,candidate,opts);
  return {fixed:false,reason:plan?.ok?'此位置可配置角碼，尚未確認生成固定孔。':`無法配置角碼：${plan?.reason || '找不到接合板，請重新選面'}`};
}
