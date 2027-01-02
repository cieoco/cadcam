import {axleGeometry} from '../blocks/axle-set.js';
import {axleHoles} from '../blocks/used-holes.js';
import {attachTabNutHardware} from './tab-nut-hardware.js';
import {mecanumBodies} from './mecanum-solids.js';
import {chainContour} from '../blocks/chain-path.js';
import {sprocketOutline} from '../blocks/transmission-geometry.js';
import {CHAIN_25} from '../core/chain-drive.js';
/** Scene structure supplies heights; catalog supplies material. No shape reconstruction. */
import { IDENTITY_4, multiply4 } from './orthogonal-3d.js';
import {assemblyRoles} from '../blocks/assembly-roles.js';
import {readConnectionDescriptor} from '../blocks/connection-descriptor.js';
import { poseMatrix, moduleFramePose } from '../blocks/part-geometry.js';
import {isDisk,diskDiameter,rollerSections} from '../blocks/disk-plate.js';
const unit=v=>{const n=Math.hypot(v.x,v.y,v.z);return {x:v.x/n,y:v.y/n,z:v.z/n};};
const basis=(u,v,n,p)=>[u.x,u.y,u.z,0,v.x,v.y,v.z,0,n.x,n.y,n.z,0,p.x,p.y,p.z,1];

/** Child matrices already include all ancestors. Never compose a second parent. */
export function attachPartMaterials(model,catalog,{comps=[],modules=[],params={},points={},assemblyScope=false}={}) {
  const materialParts=[],diagnostics=[...catalog.diagnostics];
  const fixedIds=new Set(comps.flatMap(c=>[c.p1,c.p2,c.p3].filter(p=>p&&['fixed','motor'].includes(p.type)).map(p=>p.id)));
  const usedElsewhere=(owner,id)=>comps.some(o=>o!==owner&&(['p1','p2','p3','m1','m2'].some(k=>o[k]?.id===id)||(o.holes||[]).some(h=>h?.id===id)||(o.standardBlank?.mountHoles||[]).some(h=>h?.id===id)||o.motorMount?.center===id));
  const boxReferences=new Set(comps.flatMap(c=>c.boxPanel?[c.p1.id,c.p2.id]:c.wheelWidthMm!==undefined?[c.p2.id]:c.type==='gear'&&c.standardBlank?.kind==='gear'?[c.p2,...(c.holes||[])].filter(p=>p?.id&&!usedElsewhere(c,p.id)).map(p=>p.id):c.type==='triangle'&&c.standardBlank?.kind==='plate'?['p1','p2','p3'].map(k=>c[k]).filter(p=>p?.id&&!p.physicalMotor&&c.motorMount?.center!==p.id&&!usedElsewhere(c,p.id)).map(p=>p.id):[]));
  const bores=axleHoles(comps);
  for(const c of comps)if(c.axleSet)boxReferences.add(c.p1.id);
  const add=(id,localMatrix,parent,pickKey,color,geometry=catalog.parts[id])=>{
    if(!geometry||!localMatrix||!localMatrix.every(Number.isFinite)){diagnostics.push({status:'not_supported',code:'material_pose_or_geometry_missing',sourceIds:[id],pickKey});return false;}
    const comp=comps.find(c=>c.id===id),fixed=isDisk(comp)&&fixedIds.has(comp.p1.id)&&fixedIds.has(comp.p2.id);
    materialParts.push({...(comp?.boxPanel?.chassisDeck?{chassisDeck:comp.boxPanel.chassisDeck}:{}),partId:id,moduleId:geometry.moduleId,pickKey,geometry,pose:{partId:id,matrix:multiply4(parent,localMatrix)},color:comp?.wheelWidthMm!==undefined?'#374151':color,
      ...(isDisk(comp)?comp.wheelWidthMm!==undefined?{wheelAppearance:{radius:diskDiameter(comp)/2}}:{diskMark:{radius:diskDiameter(comp)/2,fixed,angle:fixed?Math.PI/2-Math.atan2(comp.p2.y-comp.p1.y,comp.p2.x-comp.p1.x):0}}:{}),
      ...(geometry.connectionId?{connectionId:geometry.connectionId,bracketId:geometry.bracketId,holePairId:geometry.holePairId}: {})});
    const sections=rollerSections(comp);
    if(sections?.far){
      const near=materialParts.at(-1);
      const append=(suffix,z,shape,appearance)=>{
        const partId=id+suffix;
        const matrix=multiply4(near.pose.matrix,poseMatrix(undefined,0,z));
        materialParts.push({partId,rollerId:id,moduleId:near.moduleId,pickKey,
          pose:{partId,matrix},geometry:{...geometry,...shape,id:partId,partId},...appearance});
      };
      if(sections.middle>0)append('-rubber',sections.end,{
        kind:'roller-rubber',thicknessMm:sections.middle,holes:comp.axleSet?geometry.holes.filter(h=>Math.hypot(h.x,h.y)<.001):[],cutouts:[],cuttable:false
      },{color:'#374151',cuttable:false});
      append('-end',sections.far,{}, {color,diskMark:near.diskMark});
    }
    return true;
  };
  const visit=(scene,parent,prefix='')=>{
    // Generator reference points locate panels; they are not drilled pivots or pins.
    if(boxReferences.size)scene={...scene,pins:(scene.pins || []).filter(p=>!boxReferences.has(p.id)),grounds:(scene.grounds || []).filter(p=>!boxReferences.has(p.id))};
    const frame=scene.frame && {...scene.frame};
    if(frame&&add('frame',poseMatrix(undefined,0,frame.z),parent,`${prefix}frame`,frame.color))frame.materialPartId='frame';
    const sticks=(scene.sticks || []).map(s=>{
      const matrix=poseMatrix(s.a,Math.atan2(s.b.y-s.a.y,s.b.x-s.a.x),s.z);
      return add(s.id,matrix,parent,`${prefix}stick:${s.id}`,s.color)?{...s,materialPartId:s.id}:s;
    });
    const plates=(scene.plates || []).map(p=>{
      const geometry=Object.values(catalog.parts).find(g=>g.kind==='triangle'&&g.binding.pointIds.join(',')===p.ids.join(','))
        ||Object.values(catalog.parts).find(g=>g.kind==='fusion'&&g.sourceIds.some(id=>comps.find(c=>c.id===id&&c.type==='triangle'&&[c.p1.id,c.p2.id,c.p3.id].join(',')===p.ids.join(','))));
      if(!geometry){diagnostics.push({status:'not_supported',code:'plate_material_missing',sourceIds:p.ids});return p;}
      const [a,b]=geometry.binding.pointIds.map(id=>points[id]);
      if(!a||!b){add(geometry.id,null,parent,`${prefix}plate:${p.ids.join('-')}`,p.color);return p;}
      const theta=Math.atan2(b.y-a.y,b.x-a.x)-(geometry.binding.seedAngle || 0);
      return add(geometry.id,poseMatrix(a,theta,p.z),parent,`${prefix}plate:${p.ids.join('-')}`,p.color)?{...p,materialPartId:geometry.id}:p;
    });
    const gears=(scene.gears || []).map(g=>{
      const geometry=catalog.parts[g.id];
      return add(g.id,poseMatrix(g.center,g.angle-(geometry?.binding.seedAngle || 0),g.z),parent,`${prefix}gear:${g.id}`,g.color)?{...g,partGeometry:geometry,materialPartId:g.id}:g;
    });
    const modulePlates=(scene.modulePlates || []).map(p=>{
      const id=`${p.moduleId}-frame`,geometry=catalog.parts[id];
      return add(id,geometry&&moduleFramePose(geometry,modules,comps,points,p.z),parent,`${prefix}modframe:${p.moduleId}`,p.color || '#8799aa')?{...p,materialPartId:id}:p;
    });
    const racks=(scene.racks || []).map(r=>add(r.id,poseMatrix(r.ref,r.axisDeg*Math.PI/180,r.z),parent,`${prefix}rack:${r.id}`,r.color)?{...r,materialPartId:r.id}:r);
    // 外購件只在場景建立實體，不寫入切割目錄。
    const purchased=(p,key,matrix,shape)=>{
      const geometry={partId:p.id,kind:p.kind,moduleId:comps.find(c=>c.id===(p.sourceId??p.id))?.moduleId ?? null,
        sourceIds:[p.sourceId??p.id],thicknessMm:p.thickness,holes:[],cutouts:[],...shape};
      return add(p.id,matrix,parent,prefix+key+':'+p.id,p.color,geometry)?{...p,materialPartId:p.id}:p;
    };
    const pulleys=(scene.pulleys || []).map(p=>{
      if(p.kind!=='sprocket'||!(p.teeth>=3))return p;
      return purchased(p,'pulley',poseMatrix(p.center,p.angle,p.z),{
        outlines:[sprocketOutline(p.teeth)],holes:[{x:0,y:0,r:bores.get(p.sourceId || p.id)?.[0].diameterMm/2 || 3.4*1.05}]});
    });
    const belts=(scene.belts || []).map(b=>{
      if(b.kind!=='chain')return b;
      const {driver:a,driven:d}=b,dx=d.center.x-a.center.x,dy=d.center.y-a.center.y;
      const start={x:0,y:0},end={x:Math.hypot(dx,dy),y:0};
      const contour=offset=>chainContour(start,a.radius+offset,end,d.radius+offset);
      const half=CHAIN_25.plateHeight/2,outer=contour(half),inner=contour(-half);
      if(!outer.length||!inner.length)return b;
      return purchased(b,'belt',poseMatrix(a.center,Math.atan2(dy,dx),b.z),{
        outlines:[outer],cutouts:[{points:inner}],sprocketIds:[a.id,d.id]});
    });
    const result={...scene,frame,sticks,plates,gears,modulePlates,racks,pulleys,belts};
    for(const key of ['rails','carriages','cams','pulleys','belts','motors','pins','grounds'])for(const [i,p] of (result[key] || []).entries()){
      if(p.materialPartId)continue;
      diagnostics.push({status:'not_supported',code:'material_representation_not_supported',kind:key,sourceIds:[p.id || `${prefix}${key}:${i}`]});
    }
    return result;
  };
  const main=visit(model,IDENTITY_4);
  main.orthogonal=(model.orthogonal || []).map(child=>{
    for(const d of child.diagnostics || [])diagnostics.push({...d,status:'not_supported',sourceIds:[d.partId || child.id]});
    if(child.displayAnchor?.resolvedEndpoint===false)diagnostics.push({status:'not_supported',code:'material_endpoint_unresolved',sourceIds:[child.id]});
    return {...child,model:visit(child.model,child.matrix,`${child.id}/`)};
  });
  for(const [i,b] of (model.brackets || []).entries()) {
    const ax=b.axes,p={x:b.center.x-ax[2].x*b.size.z/2,y:b.center.y-ax[2].y*b.size.z/2,z:b.center.z-ax[2].z*b.size.z/2};
    if(!add(b.id,basis(ax[0],ax[1],ax[2],p),IDENTITY_4,`${b.moduleId}/bracket:${i}`,'#a8afb5'))diagnostics.push({status:'not_supported',code:'legacy_bracket_material_bridge',sourceIds:[b.id || b.moduleId]});
  }
  for(const [i,s] of (model.screws || []).entries()) {
    const n=unit({x:s.tip.x-s.head.x,y:s.tip.y-s.head.y,z:s.tip.z-s.head.z});
    const helper=Math.abs(n.z)<.9?{x:0,y:0,z:1}:{x:0,y:1,z:0};
    const u=unit({x:helper.y*n.z-helper.z*n.y,y:helper.z*n.x-helper.x*n.z,z:helper.x*n.y-helper.y*n.x});
    const v={x:n.y*u.z-n.z*u.y,y:n.z*u.x-n.x*u.z,z:n.x*u.y-n.y*u.x};
    if(s.nut){
      const p={x:s.head.x+n.x*s.nut.offset,y:s.head.y+n.y*s.nut.offset,z:s.head.z+n.z*s.nut.offset};
      add(s.nut.id,basis(u,v,n,p),IDENTITY_4,`${s.moduleId}/nut:${i}`,'#777e86');
    }
    add(s.id,basis(u,v,n,s.head),IDENTITY_4,`${s.moduleId}/screw:${i}`,'#414952');
    add(`${s.id}/head`,basis(u,v,n,{x:s.head.x-n.x*s.headHeightMm,y:s.head.y-n.y*s.headHeightMm,z:s.head.z-n.z*s.headHeightMm}),IDENTITY_4,`${s.moduleId}/screw:${i}`,'#414952');
  }
  main.brackets=(model.brackets || []).map(b=>({...b,materialPartId:catalog.parts[b.id]?b.id:null}));
  main.screws=(model.screws || []).map(s=>({...s,materialPartId:catalog.parts[s.id]?s.id:null}));
  if(assemblyScope){
    const active=new Set(assemblyRoles(modules).machine);
    const shown=new Set(materialParts.map(p=>p.partId));
    for(const geometry of Object.values(catalog.parts))if((geometry.moduleId==null || active.has(geometry.moduleId))&&!shown.has(geometry.partId))diagnostics.push({status:'not_supported',code:'expected_material_pose_missing',sourceIds:[geometry.partId],moduleId:geometry.moduleId});
    for(const mod of modules.filter(m=>m.mount?.face)){
      const connection=readConnectionDescriptor({comps,modules,childId:mod.id});
      if(!connection.capabilities.geometry)for(const d of connection.diagnostics)diagnostics.push({...d,status:'not_supported',sourceIds:[d.partId || mod.id]});
    }
  }
  for(const c of comps)if(c.axleSet){
    try {materialParts.push(...axleGeometry(c,materialParts).solids);}
    catch(e){diagnostics.push({status:'fail',code:'axle_invalid',sourceIds:[c.id],reason:e.message});}
  }
  attachTabNutHardware(materialParts,catalog.extras?.tabNutPlans,comps);
  const base=materialParts.find(p=>p.chassisDeck===1),collisionParts=base?mecanumBodies(base):[];
  return {...main,materialParts,...(base?{collisionParts}:{}),holeDisplaySource:{comps,modules,params,omitted:catalog.extras?.tabNutGeometry},geometryDiagnostics:diagnostics,geometryKey:catalog.key};
}
