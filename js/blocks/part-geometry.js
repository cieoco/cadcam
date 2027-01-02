import {rollerSections} from './disk-plate.js';
import {planActuatorPlateHoles} from './actuator-plate-holes.js';
import {tabNutPartGeometry} from './tab-nut-plan.js';
import {inspectBarFusion} from './bar-fusion-geometry.js';
/** Fabrication geometry is design data; solved positions are separate PartPose data. */
import * as Exporters from './exporters.js';
import { pointCoords, frameConnectorNodes } from './model.js';
import { frameStockOf } from './frame-stock.js';
import { memberStock } from './member-stock.js';
import { FABRICATION_DEFAULTS,actuatorMountSettings } from './fabrication-profile.js';
import { compileAssembly, solveAssembly, machineFrameComps, machineMounts, outputPose, splitFrameMounts } from './assembly.js';
import { deriveMotorMounts } from './build-plan-core.js';
import { framePlateHomes } from './module-plates.js';
import {identifiedHoles} from './part-hole-trace.js';
import {syringeClampFrameNodes} from './syringe-shape.js';
import {fixedSyringePointIds,attachmentPoint} from '../core/syringe.js';
import {inside} from './part-fusion.js';
import {assemblyRoles} from './assembly-roles.js';
import { orthogonalExportExtras, withWorldAdapterNodes } from './orthogonal-joint.js';

export const PART_GEOMETRY_VERSION = 1;
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
const localizer=(a,b)=>{const t=angle(a,b),c=Math.cos(t),s=Math.sin(t);return p=>({x:(p.x-a.x)*c+(p.y-a.y)*s,y:-(p.x-a.x)*s+(p.y-a.y)*c});};
const mapGeometry=(g,move)=>({outlines:(g.outlines || (g.outline?[g.outline]:[])).map(r=>r.map(move)),holes:(g.holes || []).map(h=>({...h,...move(h)})),cutouts:(g.cutouts || []).map(c=>({...c,points:c.points.map(move)}))});
const identityPoint=p=>({x:p.x,y:p.y});
const circle=r=>Array.from({length:48},(_,i)=>({x:r*Math.cos(i*Math.PI/24),y:r*Math.sin(i*Math.PI/24)}));
const edgeDistance=(p,ring)=>Math.min(...ring.map((a,i)=>{const b=ring[(i+1)%ring.length],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}));

/** Key intentionally excludes drive angle and camera. All shape dependencies remain. */
export function partGeometryKey({comps=[],modules=[],params={},fabrication={},exportSettings={},frameNodes,mounts,frameMounts,includeSpareFrames=false}={}) {
  const {theta,...designParams}=params;
  return JSON.stringify([PART_GEOMETRY_VERSION,comps,modules,designParams,fabrication,exportSettings,frameNodes,mounts,frameMounts,includeSpareFrames]);
}

export function buildPartGeometryCatalog(args={}) {
  const input=structuredClone(args),seats=input.modules?.some(m=>m.designInstance)?planActuatorPlateHoles(input,{assembly:true}):{};
  if(seats.ok)input.comps=seats.comps;
  const {modules=[],params={},fabrication={},frameNodes}=input,comps=Exporters.machinedComps(input.comps,modules,params);
  // 另一片獨立板可能共用機架點，使自動機架排除該點；此時保留完整承載桿。
  const visibleFrameIds=new Set((frameNodes||frameConnectorNodes(comps)).map(p=>p.id));
  for(const syringe of comps.filter(c=>c.type==='syringe'&&['fixed-axis','pivot'].includes(c.mountMode))){
    const host=comps.find(c=>c.id===syringe.a.componentId);
    if(host?.type==='bar'&&!host.barFusionRoot&&!host.frameSeparate&&[host.p1,host.p2].some(p=>!visibleFrameIds.has(p.id)))host.frameSeparate=true;
  }
  const settings={...(fabrication.export || {}),...(input.exportSettings || {}),drive:fabrication.drive || FABRICATION_DEFAULTS.drive};
  const stockMm=Number(fabrication.cnc?.stockThicknessMm) || FABRICATION_DEFAULTS.cnc.stockThicknessMm;
  const joint=fabrication.joint || FABRICATION_DEFAULTS.joint;
  const mounts=input.mounts || deriveMotorMounts(comps).map(m=>({...m,settings:actuatorMountSettings(fabrication,m.kind)})),split=Exporters.splitMountsByHost(comps,mounts);
  const extras=orthogonalExportExtras(comps,modules,params,{stockMm,joint,exportSettings:settings,fabrication});
  const parts={},diagnostics=[...(extras.diagnostics || [])],memberStocks={},fusedParts={};
  const motors=Object.fromEntries(comps.flatMap(c=>[c,c.p1,c.p2,c.p3,...(c.holes||[]),...(c.standardBlank?.mountHoles||[])].filter(p=>p?.physicalMotor).map(p=>[String(p.physicalMotor),0])));
  const solved=solveAssembly(compileAssembly(comps,modules,{params}),{thetaDeg:0,motorAngles:motors});
  const homePoints={...pointCoords(comps),...(solved.isValid?solved.points:{})};
  if(!solved.isValid)diagnostics.push({status:'not_supported',code:'design_reference_unsolved',sourceIds:comps.map(c=>c.id)});
  const add=(id,kind,g,thicknessMm,sourceIds,binding,moduleId=null)=>{
    const geometry=mapGeometry(g,identityPoint);
    if(!geometry.outlines.length){diagnostics.push({status:'not_supported',code:'material_outline_missing',sourceIds});return;}
    // 獨立承載板共用同一管夾孔來源；一般固定桿仍由自動機架承接。
    const host=comps.find(c=>c.id===id),fixed=fixedSyringePointIds(comps);
    if(['bar','triangle'].includes(kind)&&host&&!host.barFusion?.framePointIds&&(host.frameSeparate||host.type==='triangle')&&[host.p1,host.p2,host.p3].filter(Boolean).every(p=>fixed.has(p.id))){
      const local=localizer(host.p1,host.p2),nodes=syringeClampFrameNodes(comps.filter(c=>c.type!=='syringe'||c.a?.componentId===id),[host.p1,host.p2,host.p3].filter(Boolean));
      for(const n of nodes){
        const h={...local(n),r:n.holeDiameterMm/2,id:n.id,layer:n.holeLayer};
        if(!geometry.outlines.some(r=>inside(h,r)&&edgeDistance(h,r)>h.r)||geometry.cutouts.some(c=>inside(h,c.points)||edgeDistance(h,c.points)<=h.r))throw Error('承載板無法容納管夾配對孔，請調整位置或板件外形。');
        const old=geometry.holes.find(q=>Math.hypot(q.x-h.x,q.y-h.y)<.001);
        if(old){old.r=Math.max(old.r,h.r);old.mountIds=[...(old.mountIds||[]),h.id];continue;}
        if(geometry.holes.some(q=>Math.hypot(q.x-h.x,q.y-h.y)<q.r+h.r))throw Error('管夾配對孔與既有孔重疊，請調整安裝位置。');
        geometry.holes.push(h);
      }
    }
    // 真實推桿連接孔與畫面共用 attachmentPoint；不能用幽靈求解點冒充已鑽孔。
    if(['bar','triangle'].includes(kind)&&host){
      const a=homePoints[host.p1.id],b=homePoints[host.p2.id],local=localizer(a,b);
      for(const s of comps.filter(c=>c.type==='syringe'&&['fixed-axis','pivot'].includes(c.mountMode)&&c.b?.componentId===id)){
        const p=attachmentPoint(s.b,comps,params,homePoints);if(!p)throw Error('針筒推桿接合位置無法核對。');
        const h={...local(p),r:(settings.holeDiameterMm||3.2)/2,id:`${s.id}_rod`,layer:'SYRINGE_ROD'};
        const old=geometry.holes.find(q=>Math.hypot(q.x-h.x,q.y-h.y)<.001);
        if(old){if(old.r+.001<h.r)throw Error('既有推桿接孔小於設定孔徑。');old.mountIds=[...(old.mountIds||[]),h.id];continue;}
        if(!geometry.outlines.some(r=>inside(h,r)&&edgeDistance(h,r)>=h.r+1-.001)||geometry.cutouts.some(c=>inside(h,c.points)||edgeDistance(h,c.points)<h.r+1-.001)||geometry.holes.some(q=>Math.hypot(q.x-h.x,q.y-h.y)<q.r+h.r+1-.001))throw Error('針筒推桿接孔與孔槽或板邊間距不足1 mm。');
        geometry.holes.push(h);
      }
    }
    const record={id,partId:id,kind,moduleId,sourceIds,geometryVersion:PART_GEOMETRY_VERSION,thicknessMm,...geometry,binding};
    record.holes=identifiedHoles(id,record.holes);
    record.cutouts=record.cutouts.map((c,i)=>({...c,id:c.id || `${id}/cutout:${c.layer || 'CUTOUT'}:${i}`,purpose:c.layer || 'CUTOUT'}));
    parts[id]=record;
  };
  for(const comp of comps) {
    try {
      const roller=rollerSections(comp);
      const stock={...memberStock(comp),thicknessMm:comp.wheelWidthMm??roller?.end??(comp.shape==='disk'?stockMm:Number(comp.stock?.thicknessMm) || stockMm)};
      // 組合滾輪以近端片的內面對準層位，單片仍沿用原本的底面。
      if(roller?.far)stock.layerOffsetMm=-roller.end;
      if(comp.type==='bar') {
        if(comp.barFusionRoot && !comp.barFusion)continue;
        if(comp.barFusion){
          Exporters.assertFusionFeatures(comps,mounts,extras);
          const f=inspectBarFusion(comps,comp,params,settings,extras);if(!f.ok)throw Error(f.reason);
          add(comp.id,'bar',f.geometry,f.frameThicknessMm||stock.thicknessMm,f.data.members,{kind:'member',...(f.data.framePointIds?{framePointIds:f.data.framePointIds}:{}),pointIds:[...new Set([comp.p1.id,comp.p2.id,...f.data.points.map(p=>p.id),...(f.data.framePointIds||[])])]},comp.moduleId);
          memberStocks[comp.id]=stock;continue;
        }
        const a=homePoints[comp.p1.id],b=homePoints[comp.p2.id],length=Math.hypot(b.x-a.x,b.y-a.y);
        const g=tabNutPartGeometry(extras,comp,{local:true}) || (split.hosted.has(comp.id)?Exporters.hostedBarGeometry(comp,homePoints,settings,split.hosted.get(comp.id),extras.linkHoles[comp.id] || []):Exporters.inspectLinkExport(comp,length,settings,extras.linkHoles[comp.id] || []));
        add(comp.id,'bar',g,stock.thicknessMm,[comp.id],{kind:'member',pointIds:[comp.p1.id,comp.p2.id]},comp.moduleId);
        memberStocks[comp.id]=stock;
      } else if(comp.type==='triangle'&&!comp.fusedWith) {
        const ids=[comp.p1.id,comp.p2.id,comp.p3.id],points=ids.map(id=>homePoints[id]);
        const g=tabNutPartGeometry(extras,comp) || Exporters.inspectPlateExport(comp,points,settings,split.hosted.get(comp.id),extras.plateHoles[comp.id] || []);
        add(comp.id,'triangle',mapGeometry(g,localizer(points[0],points[1])),stock.thicknessMm,[comp.id],{kind:'member',pointIds:ids},comp.moduleId);
        memberStocks[ids.join(',')]=stock;
      } else if(comp.type==='gear') {
        memberStocks[comp.id]=stock;
        const plate=comps.find(p=>p.fusedWith===comp.id);
        if(plate) {
          Exporters.assertFusionFeatures(comps,mounts,extras);
          const f=Exporters.inspectFusion(comps,plate,params,settings);
          if(!f.ok)throw Error(f.reason);
          add(comp.id,'fusion',f.geometry,Number(plate.stock?.thicknessMm) || stockMm,[comp.id,plate.id],{kind:'gear',pointIds:[comp.p1.id,comp.p2.id],seedAngle:angle(comp.p1,comp.p2)},comp.moduleId);
          fusedParts[comp.id]={...f,ids:[plate.p1.id,plate.p2.id,plate.p3.id],thicknessMm:parts[comp.id].thicknessMm};
        } else add(comp.id,'gear',Exporters.inspectGearExport(comp,params,settings,comps),stock.thicknessMm,[comp.id],{kind:'gear',pointIds:[comp.p1.id,comp.p2.id],seedAngle:angle(comp.p1,comp.p2)},comp.moduleId);
      } else if(comp.type==='rack') {
        const pinion=comps.find(c=>c.type==='gear'&&c.id===comp.pinion);
        add(comp.id,'rack',Exporters.inspectRackExport(comp,params,pinion),stock.thicknessMm,[comp.id],{kind:'rack',pointIds:[comp.p1.id],axisDeg:Number(comp.axisDeg) || 0},comp.moduleId);
        memberStocks[comp.id]=stock;
      } else if(!['anchor','motor','triangle'].includes(comp.type))diagnostics.push({status:'not_supported',code:'material_kind_not_supported',sourceIds:[comp.id],kind:comp.type});
    } catch(e){diagnostics.push({status:'not_supported',code:'material_geometry_unavailable',sourceIds:[comp.id],reason:e.message});}
  }
  const mainNodes=withWorldAdapterNodes(frameNodes || frameConnectorNodes(machineFrameComps(comps,modules)),extras);
  const worldMounts=input.frameMounts || machineMounts(splitFrameMounts(split.free,comps,modules).world,comps,modules);
  const frame=Exporters.inspectFrameExport(mainNodes,settings,worldMounts);
  if(frame?.outlines?.length){
    const nodeIds=new Set(mainNodes.map(n=>n.id));
    const owners=[...new Set(comps.filter(c=>[c.p1,c.p2,c.p3].some(p=>p&&nodeIds.has(p.id))).map(c=>c.moduleId || null))];
    add('frame','frame',frame,frameStockOf(mainNodes).thicknessMm || stockMm,['frame'],{kind:'frame'},owners.length===1?owners[0]:null);
    parts.frame.sourceModuleIds=owners;
  }
  const homes=framePlateHomes(comps,modules,params,{exportSettings:settings,mounts,joint,stockMm,fabrication});
  // 未接合機構在組立預覽仍有自己的底板；不併入世界機架，也不改製作包範圍。
  if(input.includeSpareFrames)for(const id of assemblyRoles(modules).spare){
    const own=comps.filter(c=>c.moduleId===id),nodes=frameConnectorNodes(own);
    const ids=new Set(own.flatMap(c=>[c.p1,c.p2,c.p3].filter(Boolean).map(p=>p.id)));
    const g=Exporters.inspectFrameExport(nodes,settings,split.free.filter(m=>ids.has(m.pointId)));
    if(g?.outlines?.length)homes.push({moduleId:id,name:`${id}-frame`,plane:null,stockMm:g.thicknessMm || stockMm,
      geometry:{outlines:g.outlines,holes:g.holes || [],cutouts:g.cutouts || []}});
  }
  for(const h of homes)add(h.name,'mounted-frame',h.geometry,h.stockMm,[h.moduleId,'frame'],{kind:'module-frame'},h.moduleId);
  for(const adapter of extras.adapters)for(const b of adapter.physical || [])for(const w of b.wings) {
    if(b.bend && w===b.wings[0]){
      const bend=b.bend;
      add(bend.id,'bracket-wing',{outlines:[bend.outline]},bend.size.z,[b.connectionId],{kind:'bracket'},adapter.moduleId);
      Object.assign(parts[bend.id],{connectionId:b.connectionId,bracketId:b.id});
    }
    const box=w.box,th=box.size.z;
    const holeDelta={x:box.hole.center.x-box.center.x,y:box.hole.center.y-box.center.y,z:box.hole.center.z-box.center.z};
    add(box.id,'bracket-wing',{outlines:[[{x:-box.size.x/2,y:-box.size.y/2},{x:box.size.x/2,y:-box.size.y/2},{x:box.size.x/2,y:box.size.y/2},{x:-box.size.x/2,y:box.size.y/2}]],holes:[{id:box.hole.id,connectionId:b.connectionId,holePairId:box.holePairId,wingId:box.id,x:dot(holeDelta,box.axes[0]),y:dot(holeDelta,box.axes[1]),r:box.hole.diameterMm/2,layer:b.spec.facePrint?'M3_THROUGH':'M3_THREAD'}]},th,[b.connectionId],{kind:'bracket'},adapter.moduleId);
    Object.assign(parts[box.id],{connectionId:b.connectionId,bracketId:b.id,holePairId:box.holePairId});
    const s=w.screw;
    if(s.nut){
      const outline=Array.from({length:6},(_,i)=>({x:3.175*Math.cos(i*Math.PI/3),y:3.175*Math.sin(i*Math.PI/3)}));
      add(s.nut.id,'nut',{outlines:[outline],holes:[{x:0,y:0,r:1.5,holePairId:s.holePairId}]},s.nut.thickness,[s.connectionId],{kind:'nut'},adapter.moduleId);
      Object.assign(parts[s.nut.id],{connectionId:b.connectionId,bracketId:b.id,holePairId:s.holePairId});
    }
    add(s.id,'screw',{outlines:[circle(s.diameterMm/2)]},s.lengthMm,[s.connectionId],{kind:'screw'},adapter.moduleId);
    add(`${s.id}/head`,'screw-head',{outlines:[circle(s.headDiameterMm/2)]},s.headHeightMm,[s.connectionId],{kind:'screw-head'},adapter.moduleId);
    Object.assign(parts[`${s.id}/head`],{solid:{kind:'pan-head',profile:[[0,s.headHeightMm],[s.headDiameterMm/2,s.headHeightMm],[s.headDiameterMm/2,s.headHeightMm*.45],[s.headDiameterMm*.43,s.headHeightMm*.15],[s.headDiameterMm*.25,0],[0,0]],radiusMm:s.headDiameterMm/2,heightMm:s.headHeightMm}});
    for(const id of [s.id,`${s.id}/head`])Object.assign(parts[id],{connectionId:b.connectionId,bracketId:b.id,holePairId:s.holePairId});
  }
  return {key:partGeometryKey(args),geometryVersion:PART_GEOMETRY_VERSION,parts,diagnostics,homePoints,memberStocks,fusedParts,extras,frameHomes:homes};
}

export function createPartGeometrySource() {
  let cached=null;
  return {get(args){const key=partGeometryKey(args);if(cached?.key!==key)cached=buildPartGeometryCatalog(args);return cached;},invalidate(){cached=null;}};
}

export const poseMatrix=(a={x:0,y:0},theta=0,z=0)=>{const c=Math.cos(theta),s=Math.sin(theta);return [c,s,0,0,-s,c,0,0,0,0,1,0,a.x,a.y,z,1];};
export function moduleFramePose(geometry,modules,comps,points,z) {
  const mod=modules.find(m=>m.id===geometry.moduleId);
  if(!mod?.mount || mod.mount.face || mod.mount.orient)return poseMatrix(undefined,0,z);
  const host=modules.find(m=>m.id===mod.mount.to.module),now=host&&outputPose(host,mod.mount.to.output,points,comps),ref=mod.mount.ref;
  if(!now||!ref)return null;
  const t=(now.a-ref.a)*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
  return poseMatrix({x:now.x-ref.x*c+ref.y*s,y:now.y-ref.x*s-ref.y*c},t,z);
}
