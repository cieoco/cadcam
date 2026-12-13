import assert from 'node:assert/strict';
import {spawnPlateSurfaces,spawnPlateDefaults,buildSpawnPlateCandidate} from '../js/blocks/spawn-plate-from-face.js';
import {fourWheelChassisSnapshot} from '../js/blocks/four-wheel-chassis-example.js';
import {buildFaceCandidate,faceCandidateModel,validateFaceCandidate} from '../js/blocks/face-candidate.js';
import {makeStandardBlank,resizeStandardBlank} from '../js/blocks/standard-blank.js';
import {prepareDesignPlacement} from '../js/blocks/design-placement.js';
import {applyMatrix4} from '../js/blocks3d/orthogonal-3d.js';
import {transformMatePoint} from '../js/blocks/face-mate.js';
import {toSnapshot,normalizeSnapshot} from '../js/blocks/schema.js';
import {createDesignInstance} from '../js/blocks/design-instances.js';
import {storedProject} from '../js/blocks/project-envelope.js';

const snap=fourWheelChassisSnapshot();
const state={...snap,topo:{params:snap.params,assemblyMembers:snap.assemblyMembers}};
const before=structuredClone(state);
const second=state.modules.find(m=>m.designInstance?.sourceId==='Mod2');
const [surface]=spawnPlateSurfaces(state,second.id);
assert.equal(surface.compId,second.designInstance.tokens.Blank137);
assert.deepEqual(surface.straightFaces,['front','back','left','right']);
const d=spawnPlateDefaults(state,surface,'right');
assert.deepEqual(d,{columns:15,rows:6,mode:'upright',align:'center',flip:false});
const make=options=>buildSpawnPlateCandidate(state,{surface,face:'right',...d,...options});
let r=await make({});
assert.ok(r.ok,r.reason);
assert.deepEqual(state,before);
assert.equal(r.lengthMm,125);
assert.equal(r.spanMm,112);
assert.equal(r.widthSpanMm,40);
assert.ok(r.validation.material);
const child=r.work.modules.find(m=>m.id===r.moduleId);
assert.equal(child.mount.to.module,second.id);
assert.equal(child.placementPlane,'yz');
assert.deepEqual(child.mount.face.selection.faceRelations.map(x=>x.kind),['mate','flush','center']);
assert.equal(child.mount.face.selection.brackets,undefined);
assert.equal(child.mount.face.selection.fastener,undefined);
const plate=r.work.comps.find(c=>c.id===r.partId);
assert.deepEqual(plate.standardBlank,{kind:'plate'});
assert.ok(!Object.isFrozen(plate));
assert.equal(plate.p1.type,'fixed');
assert.equal(plate.p2.type,'fixed');
assert.ok(r.work.topo.assemblyMembers.includes(child.id));
const modelPart=(model,id)=>model.materialParts.find(p=>p.partId===id);
const preview=modelPart(r.model,plate.id).pose.matrix;
const zRange=part=>{
  const values=part.geometry.outlines.flat().flatMap(p=>[0,part.geometry.thicknessMm].map(z=>applyMatrix4(part.pose.matrix,{...p,z}).z));
  return [Math.min(...values),Math.max(...values)];
};
const hostZ=zRange(modelPart(r.model,surface.compId)),newZ=zRange(modelPart(r.model,plate.id));
assert.ok(Math.abs(hostZ[1]-57)<1e-6 && Math.abs(newZ[0]-hostZ[1])<1e-6 && Math.abs(newZ[1]-110)<1e-6);
const restored=normalizeSnapshot(storedProject(toSnapshot(r.work.comps,r.work.topo,r.work.counter,{modules:r.work.modules,fabrication:state.fabrication})));
assert.deepEqual(restored.modules.find(m=>m.id===child.id).mount,child.mount);
const reopened={...restored,topo:{params:restored.params,assemblyMembers:restored.assemblyMembers}};
const actual=faceCandidateModel({work:reopened}).model;
assert.deepEqual(modelPart(actual,plate.id).pose.matrix,preview);
assert.ok(createDesignInstance(r.work,child.id).ok);
const resized=resizeStandardBlank(plate,r.work.topo.params,'g',120,{comps:r.work.comps,modules:r.work.modules});
assert.ok(resized.ok,resized.message);
assert.equal(resized.comp.id,plate.id);
assert.equal(resized.params[plate.gParam],120);
assert.equal(resized.comp.stock.thicknessMm,plate.stock.thicknessMm);

// An outside seam has stock on just one side. On this chassis the side wall
// underneath and its three tab joints also constrain where the hardware fits.
const front=await buildSpawnPlateCandidate(state,{surface,face:'front',...spawnPlateDefaults(state,surface,'front'),columns:20});
assert.ok(front.ok,front.reason);
const frontWork=structuredClone({...state,...front.work});
frontWork.fabrication.joint.bracket.longLegMm=20;
const frontMember=frontWork.modules.find(m=>m.id===front.moduleId);
const offsets={L1:20,R1:21,L2:-16};
const attach=(placement,fitToEdge)=>buildFaceCandidate(frontWork,{
  childId:front.moduleId,childEndpoint:{partId:front.partId},
  hostEndpoint:{moduleId:surface.moduleId,partId:surface.compId,outputId:surface.outputId},reselect:true,
  selection:{...frontMember.mount.face.selection,brackets:{enabled:true,childPart:front.partId,offsets:placement,...(fitToEdge?{fitToEdge:true}:{})}}
});
assert.equal(attach(offsets,false).ok,false,'legacy staggered plans retain their original coordinates');
assert.equal(attach({},true).ok,false,'existing tab slots block the default positions');
const fitted=attach(offsets,true);
assert.ok(fitted.ok,fitted.reason);
assert.deepEqual(fitted.bracket.brackets.map(b=>b.side),[1,1,1]);
const checkedFront=await validateFaceCandidate(fitted);
assert.ok(checkedFront.saveable,checkedFront.reason);
assert.equal(checkedFront.validation.material.findings.length,0);
const scenePart=id=>modelPart(checkedFront.model,id);
for(const [role,id] of [['host',surface.compId],['child',front.partId]]){
  const omitted=fitted.bracket.omittedHoles[role];
  // The chassis carries legacy grid holes. New plates already exclude unused
  // grid points before bracket clearance is computed.
  if(role==='host') assert.ok(omitted.length>0);
  else {
    assert.deepEqual(omitted,[]);
    const grid=frontWork.comps.find(c=>c.id===id).holes;
    assert.ok(grid.length>0 && grid.every(p=>!scenePart(id).geometry.holes.some(h=>h.id===p.id)));
  }
  for(const expected of fitted.bracket[role+'Holes'])
    assert.ok(scenePart(id).geometry.holes.some(h=>h.id===expected.id && Math.abs(h.r-expected.r)<1e-5));
  assert.ok(omitted.every(hole=>!scenePart(id).geometry.holes.some(h=>h.id===hole)));
  assert.equal(fitted.bracket[role+'Holes'].length,3);
}
// A protected machining point in the same place must block drilling again.
const protectedId=fitted.bracket.omittedHoles.host[0];
frontWork.comps.find(c=>c.id===surface.compId).holes.find(h=>h.id===protectedId).manufactured=true;
assert.equal(attach(offsets,true).ok,false);

const blank=makeStandardBlank({kind:'l',n:1,columns:12,rows:9,armRows:2});
const source=prepareDesignPlacement({modules:[{id:'Base',name:'基板',outputs:[],mount:null}],comps:[{...blank.comp,moduleId:'Base'}],
  topo:{params:blank.params,assemblyMembers:['Base']},counter:1,fabrication:{...snap.fabrication,cnc:{...snap.fabrication.cnc,stockThicknessMm:4}}},'Base');
const side=spawnPlateSurfaces(source,'Base').find(s=>s.compId===blank.comp.id);
const face='front',def=spawnPlateDefaults(source,side,face);
assert.ok(side.edgeLengths.front<(side.box.max.x-side.box.min.x)/2);
for(const [mode,align,flip] of [['upright','center',false],['upright','start',true],['parallel','end',false]]){
  r=await buildSpawnPlateCandidate(source,{surface:side,face,...def,columns:4,mode,align,flip});
  assert.ok(r.ok,r.reason);
  const c=r.work.comps.at(-1),m=r.work.modules.at(-1),transform=m.mount.face;
  assert.equal(c.stock.thicknessMm,4);
  assert.equal(r.lengthMm,36);
  const corners=[-6,30].flatMap(x=>[-6,46].flatMap(y=>[-2,2].map(z=>transformMatePoint(transform,{x,y,z}))));
  const extent=axis=>[Math.min(...corners.map(q=>q[axis])),Math.max(...corners.map(q=>q[axis]))];
  const [lo,hi]=extent('x'),[from,to]=side.edgeRanges.front;
  assert.ok(Math.abs((align==='start'?lo:align==='end'?hi:(lo+hi)/2)-(align==='start'?from:align==='end'?to:(from+to)/2))<1e-5,'placement tracks the actual short material segment');
  assert.ok(['pass','not_supported'].includes(r.validation.material.status));
  if(mode==='upright'){
    const near=flip?extent('y')[0]:extent('y')[1];
    assert.ok(Math.abs(near-side.box.max.y)<1e-5);
  }
}
for(const options of [{columns:2},{rows:0},{rows:1.5},{columns:100,rows:100},{face:'curved'}])assert.equal((await make(options)).ok,false);
assert.match((await buildSpawnPlateCandidate({...state,modules:Array(16).fill({})},{surface,face:'top',...d})).reason,/16/);
const disk=makeStandardBlank({kind:'bar',n:2});
assert.deepEqual(spawnPlateSurfaces({...source,comps:[{...disk.comp,moduleId:'Base',shape:'disk'}]},'Base'),[]);
console.log('PASS spawn plate geometry, membership, side alignment, material check, editable work, rejection and save/reopen');
